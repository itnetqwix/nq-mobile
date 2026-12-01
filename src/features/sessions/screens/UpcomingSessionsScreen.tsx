import * as SecureStore from "expo-secure-store";
import {
  dayRelation,
  groupSessionsByDay,
  localDayKey,
  parseCalendarCollapsed,
  sessionDayKey,
} from "../../../lib/sessions/sessionDay";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import {
  AppText,
  Avatar,
  Banner,
  Button,
  EmptyState,
  ListRow,
  MorphRefreshHeader,
  Pill,
  SegmentedControl,
  SessionRowSkeleton,
  Sheet,
  SkeletonGroup,
  StickyBar,
} from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefresh } from "../../../lib/refresh/useMorphRefresh";
import { layout, radii, space, typography, useTheme, useThemeColors, useThemedStyles, themedShadow } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { getSessionRefundChip } from "../../../lib/payments/paymentStatusLabels";
import { fetchScheduledMeetings } from "../../home/api/homeApi";
import { useHomeScrollHandler } from "../../home/hooks/useHomeScrollHandler";
import { useHapticRefresh } from "../../../lib/refresh/useHapticRefresh";
import {
  canEnterLesson,
  canJoinSession,
  canPromptEarlySessionEnd,
  dedupeSessionsById,
  filterSessionsForStatusTab,
  formatSessionWhen,
  getInstantAcceptDeadlineMs,
  getInstantJoinDeadlineMs,
  getJoinDisabledReason,
  getOtherParty,
  getSessionOutcomeI18nKey,
  getSessionStart,
  isInstantLesson,
  isPendingBooking,
  isSessionInProgress,
  isSessionTerminalForUI,
  normalizeSessionStatus,
  shouldShowRejoin,
} from "../../../lib/sessions/sessionUtils";
import { sameTimeNextWeekIso } from "../../../lib/sessions/rebook";
import { addSessionToCalendar } from "../../../lib/calendar/addToCalendar";
import { navigateToBookTrainer } from "../../../navigation/navigationRef";
import { InstantLessonDeadlineChip } from "../../instant-lesson/components/InstantLessonDeadlineChip";
import { InstantLessonSessionActions } from "../../instant-lesson/components/InstantLessonSessionActions";
import { SessionEarlyEndActions } from "../components/SessionEarlyEndActions";
import { useSessionBooking } from "../SessionBookingContext";
import { SessionsCalendar } from "../components/SessionsCalendar";
import type { RootStackParamList } from "../../../navigation/types";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { LiveLessonDashboardBanners } from "../../calling/components/LiveLessonDashboardBanners";
import { Icon } from "@/components/ui";

const CALENDAR_COLLAPSED_KEY = "nq.sessions-calendar-collapsed";

const STATUS_TAB_KEYS = [
  { key: "upcoming", labelKey: "sessions.tabUpcoming" },
  { key: "completed", labelKey: "sessions.tabCompleted" },
  { key: "cancelled", labelKey: "sessions.tabCancelled" },
] as const;

type StatusTab = (typeof STATUS_TAB_KEYS)[number]["key"];

type SessionsTabLabelKey =
  | "sessions.tabUpcoming"
  | "sessions.tabCompleted"
  | "sessions.tabCancelled";

const TAB_LABEL_KEYS: Record<StatusTab, SessionsTabLabelKey> = {
  upcoming: "sessions.tabUpcoming",
  completed: "sessions.tabCompleted",
  cancelled: "sessions.tabCancelled",
};

function StatusBadge({ status }: { status?: string }) {
  const { t } = useAppTranslation();
  const raw = status ?? "upcoming";
  const label = t(`sessions.status.${normalizeSessionStatus(raw)}`, {
    defaultValue: raw.charAt(0).toUpperCase() + raw.slice(1),
  });
  return <Pill label={label} tone={getBadgeTone(status)} />;
}

function getBadgeTone(status?: string): React.ComponentProps<typeof Pill>["tone"] {
  switch (normalizeSessionStatus(status)) {
    case "confirmed":
      return "success";
    case "completed":
      return "neutral";
    case "cancelled":
      return "danger";
    case "booked":
      return "warning";
    default:
      return "info";
  }
}

/** Agenda time tile — device-locale clock, e.g. “2:00” / “PM” (period is empty on 24-hour locales). */
function sessionTimeTile(session: any): { clock: string; period: string } | null {
  const start = getSessionStart(session);
  if (!start || !Number.isFinite(start.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).formatToParts(start);
    const get = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
    const clock = `${get("hour")}:${get("minute")}`;
    if (clock !== ":") return { clock, period: get("dayPeriod") };
  } catch {
    /* fall through to the manual 12-hour clock */
  }
  const hours = start.getHours();
  return {
    clock: `${hours % 12 || 12}:${String(start.getMinutes()).padStart(2, "0")}`,
    period: hours >= 12 ? "PM" : "AM",
  };
}

/** Heading for a day group; falls back to a locale date for anything past tomorrow. */
function formatDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(
    new Date(y, m - 1, d)
  );
}

type SecondaryAction = {
  key: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  title: string;
  destructive?: boolean;
  onPress: () => void;
};

function SessionCard({
  session,
  accountType,
  activeTab,
  index = 0,
  onSessionActionComplete,
}: {
  session: any;
  accountType: string | null;
  activeTab: StatusTab;
  index?: number;
  onSessionActionComplete?: () => void;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useScreenStyles();
  const isTrainer = accountType === AccountType.TRAINER;
  const other = getOtherParty(session, isTrainer);
  const name = other?.fullname || other?.fullName || t("sessions.unknown");
  const theirRole = isTrainer ? t("sessions.student") : t("sessions.trainer");
  const instant = isInstantLesson(session);
  const pending = isPendingBooking(session);
  const status = normalizeSessionStatus(session.status);
  const isCancelledTab = activeTab === "cancelled";
  const terminal = isCancelledTab || isSessionTerminalForUI(session);
  const outcomeKey = getSessionOutcomeI18nKey(session);
  const outcomeLabel = outcomeKey ? t(outcomeKey as any) : null;
  const { openSession } = useSessionBooking();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { dateLabel, timeLabel } = formatSessionWhen(session);
  const timeTile = sessionTimeTile(session);
  const joinEnabled = !terminal && canEnterLesson(session);
  const isRejoin = joinEnabled && shouldShowRejoin(session);
  const showEarlyEnd =
    activeTab === "upcoming" &&
    !terminal &&
    !pending &&
    canPromptEarlySessionEnd(session, isTrainer);
  const acceptDeadlineMs = getInstantAcceptDeadlineMs(session);
  const joinDeadlineMs = getInstantJoinDeadlineMs(session);

  const startMs = getSessionStart(session)?.getTime();
  const traineeCanCancel =
    !isTrainer &&
    !instant &&
    !terminal &&
    (pending || (status === "confirmed" && startMs != null && startMs > Date.now()));

  const refundChip = getSessionRefundChip(session);
  const rebookStartIso =
    !isTrainer && !instant && status === "completed"
      ? sameTimeNextWeekIso(getSessionStart(session)?.toISOString())
      : null;

  const handleJoin = () => {
    const lessonId = session._id ?? session.id;
    if (lessonId) navigation.navigate("Meeting", { lessonId: String(lessonId) });
  };

  const compactCta =
    terminal
      ? "details"
      : isTrainer && pending && instant
        ? "instantActions"
        : isTrainer && pending && !instant
          ? "review"
          : instant && pending && !isTrainer
            ? "join"
            : !pending
              ? "join"
              : "details";

  const [moreOpen, setMoreOpen] = useState(false);
  const detailsLabel = terminal
    ? t("sessions.viewBookingDetails")
    : t("sessions.details", { defaultValue: "Details" });
  const rebookAction =
    rebookStartIso && other?._id
      ? () =>
          navigateToBookTrainer(String(other._id), {
            startIso: rebookStartIso,
            durationMinutes: Number(session.duration ?? session.lesson_duration) || undefined,
          })
      : null;

  // One primary action per card; everything else lives in the "More" sheet.
  const secondary: SecondaryAction[] = [];
  if (compactCta === "join" && !joinEnabled && !instant && session.start_time) {
    secondary.push({
      key: "calendar",
      icon: "calendar-outline",
      title: t("sessions.addToCalendar", { defaultValue: "Add to calendar" }),
      onPress: () =>
        void addSessionToCalendar(String(session._id ?? session.id ?? ""), {
          title: t("sessions.calendarTitle", { name, defaultValue: "NetQwix lesson with {{name}}" }),
          startsAt: session.start_time,
          endsAt: session.end_time || undefined,
          description: t("sessions.calendarDetails", {
            defaultValue: "Open NetQwix a few minutes before the start time to join.",
          }),
        }),
    });
  }
  if (compactCta === "details" && rebookAction) {
    secondary.push({ key: "details", icon: "information-circle-outline", title: detailsLabel, onPress: () => openSession(session) });
  }
  if (traineeCanCancel) {
    secondary.push({
      key: "cancel",
      icon: "close-circle-outline",
      destructive: true,
      title: pending
        ? t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" })
        : t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" }),
      onPress: () => openSession(session, { intent: "cancel" }),
    });
  }

  const joinLabel = isRejoin
    ? t("sessions.rejoinSession", "Rejoin Now")
    : t("sessions.joinSession");

  return (
    <FadeInView index={index}>
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.cardBody, pressed && { opacity: 0.92 }]}
        onPress={() => openSession(session)}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${instant ? t("sessions.instantLesson") : dateLabel}${timeLabel ? `, ${timeLabel}` : ""}`}
      >
      <View style={styles.agendaRow}>
        <View style={[styles.leftRail, timeTile && joinEnabled && styles.timeTileActive]}>
          {timeTile ? (
            <>
              <AppText variant="captionStrong" style={[styles.timeTileClock, !joinEnabled && styles.timeTileMuted]}>
                {timeTile.clock}
              </AppText>
              {timeTile.period ? (
                <AppText variant="titleSm" style={[styles.timeTilePeriod, !joinEnabled && styles.timeTileMuted]}>
                  {timeTile.period}
                </AppText>
              ) : null}
            </>
          ) : (
            <Avatar user={other} uri={other?.profile_picture} name={name} size="md" />
          )}
        </View>
        <View style={styles.cardInfo}>
          <View style={styles.nameRow}>
            {timeTile ? <Avatar user={other} uri={other?.profile_picture} name={name} size="sm" /> : null}
            <AppText variant="subtitle" style={styles.cardName} numberOfLines={1}>
              {name}
            </AppText>
          </View>
          <View style={styles.metaRow}>
            <Icon
              name={instant ? "flash" : "videocam-outline"}
              size={14}
              color={instant ? c.brandAccent : c.textMuted}
            />
            <AppText variant="bodySm" tone="muted" style={styles.metaText} numberOfLines={1}>
              {instant
                ? t("sessions.instantLesson")
                : dateLabel}
              {!!timeLabel && !timeTile ? ` · ${timeLabel}` : ""}
              {!!session.category ? ` · ${session.category}` : ""}
            </AppText>
          </View>
          <AppText variant="caption" tone="muted" style={styles.cardRole}>{theirRole}</AppText>
        </View>
        <StatusBadge status={pending && !terminal ? "booked" : status} />
      </View>

      {refundChip ? (
        <Pill
          label={refundChip.label}
          tone={refundChip.tone}
          style={{ marginTop: space.sm, alignSelf: "flex-start" }}
        />
      ) : null}

      {outcomeLabel ? (
        <View style={styles.outcomeRow}>
          <Icon name="information-circle-outline" size={14} color={c.dangerText} />
          <AppText variant="caption" style={styles.outcomeText}>{outcomeLabel}</AppText>
        </View>
      ) : null}

      {instant && acceptDeadlineMs && isTrainer && pending && !terminal ? (
        <InstantLessonDeadlineChip
          deadlineMs={acceptDeadlineMs}
          label={t("sessions.respondWithin")}
        />
      ) : null}
      {instant && joinDeadlineMs && !pending && !terminal ? (
        <InstantLessonDeadlineChip
          deadlineMs={joinDeadlineMs}
          label={isTrainer ? t("sessions.traineeMustJoinWithin") : t("sessions.joinWithin")}
        />
      ) : null}
      {!isTrainer && instant && acceptDeadlineMs && pending && !terminal ? (
        <InstantLessonDeadlineChip
          deadlineMs={acceptDeadlineMs}
          label={t("sessions.coachHas")}
        />
      ) : null}

      </Pressable>

      {showEarlyEnd ? (
        <View style={styles.earlyEndWrap}>
          <SessionEarlyEndActions
            session={session}
            isTrainer={isTrainer}
            layout="column"
            size="md"
            onActionComplete={onSessionActionComplete}
          />
        </View>
      ) : null}

      <View style={styles.cardFooter}>
        {compactCta === "instantActions" ? (
          <InstantLessonSessionActions
            session={session}
            layout="row"
            size="md"
            onActionComplete={onSessionActionComplete}
          />
        ) : (
          <View style={styles.footerRow}>
            <View style={styles.footerPrimary}>
              {compactCta === "review" ? (
                <Button label={t("sessions.reviewAndConfirm")} onPress={() => openSession(session)} />
              ) : compactCta === "join" ? (
                <Button
                  label={joinLabel}
                  leftIcon="videocam"
                  disabled={!joinEnabled}
                  onPress={handleJoin}
                  accessibilityState={{ disabled: !joinEnabled }}
                />
              ) : rebookAction ? (
                <Button
                  label={t("sessions.bookSameTimeNextWeek", { defaultValue: "Book same time next week" })}
                  onPress={rebookAction}
                />
              ) : (
                <Button label={detailsLabel} variant="secondary" onPress={() => openSession(session)} />
              )}
            </View>
            {secondary.length > 0 ? (
              <Pressable
                style={({ pressed }) => [styles.moreBtn, pressed && { opacity: 0.85 }]}
                onPress={() => setMoreOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t("sessions.moreActions", { defaultValue: "More actions" })}
              >
                <Icon name="ellipsis-horizontal" size={20} color={c.textMuted} />
              </Pressable>
            ) : null}
          </View>
        )}
        {compactCta === "join" && !joinEnabled ? (
          <AppText variant="caption" tone="muted" style={styles.joinHint}>
            {getJoinDisabledReason(session) || t("sessions.joinOpensLater")}
          </AppText>
        ) : null}
      </View>

      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title={name}>
        {secondary.map((action) => (
          <ListRow
            key={action.key}
            icon={action.icon}
            title={action.title}
            destructive={action.destructive}
            hideChevron
            onPress={() => {
              setMoreOpen(false);
              action.onPress();
            }}
          />
        ))}
      </Sheet>
    </View>
    </FadeInView>
  );
}

export function UpcomingSessionsScreen({ header }: { header?: React.ReactNode } = {}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useScreenStyles();
  const homeScroll = useHomeScrollHandler();
  const { accountType } = useAuth();
  const isTrainerOuter = accountType === AccountType.TRAINER;
  const outerNavigation = useNavigation<NativeStackNavigationProp<any>>();
  const [activeTab, setActiveTab] = useState<StatusTab>("upcoming");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  /** Inner list ref — reset to top on tab change so an old offset
   *  from a long list doesn't show as a tall blank area on a short list. */
  const listScrollRef = useRef<FlashListRef<any> | null>(null);
  const [monthAnchor, setMonthAnchor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [calendarCollapsed, setCalendarCollapsed] = useState(true);

  useEffect(() => {
    SecureStore.getItemAsync(CALENDAR_COLLAPSED_KEY)
      .then((v) => {
        setCalendarCollapsed(v == null ? true : parseCalendarCollapsed(v));
      })
      .catch(() => undefined);
  }, []);

  const toggleCalendarCollapsed = useCallback(() => {
    setCalendarCollapsed((prev) => {
      const next = !prev;
      SecureStore.setItemAsync(CALENDAR_COLLAPSED_KEY, next ? "1" : "0").catch(() => undefined);
      return next;
    });
  }, []);

  const todayKey = useMemo(() => localDayKey(new Date()), []);

  /** Keep all three tabs warm so badges and empty states stay accurate. */
  const upcomingQuery = useQuery({
    queryKey: queryKeys.sessions.list("upcoming"),
    queryFn: () => fetchScheduledMeetings("upcoming"),
    staleTime: 60_000,
  });
  const completedQuery = useQuery({
    queryKey: queryKeys.sessions.completed,
    queryFn: () => fetchScheduledMeetings("completed"),
    staleTime: 120_000,
  });
  const cancelledQuery = useQuery({
    queryKey: queryKeys.sessions.list("cancelled"),
    queryFn: () => fetchScheduledMeetings("cancelled"),
    staleTime: 60_000,
  });

  const activeQuery =
    activeTab === "upcoming"
      ? upcomingQuery
      : activeTab === "completed"
        ? completedQuery
        : cancelledQuery;

  const rawSessions = activeQuery.data ?? [];
  const completedSessions = completedQuery.data ?? [];
  const isLoading = activeQuery.isLoading;
  const isError = activeQuery.isError;
  const refetch = activeQuery.refetch;

  const activeSessions = useMemo(
    () =>
      (upcomingQuery.data ?? []).filter((s: Record<string, unknown>) =>
        isSessionInProgress(s)
      ),
    [upcomingQuery.data]
  );

  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  /** Reset scroll when switching tabs so a tall prior offset doesn't leave a blank area. */
  useEffect(() => {
    listScrollRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeTab]);

  /** Pull-to-refresh haptics — tick on trigger, success/error on resolve. */
  const { refreshing: isRefetching, onRefresh: onRefreshSessions } = useHapticRefresh(refetch);

  const morphRefresh = useMorphRefresh({ onRefresh: onRefreshSessions });
  const onSessionsScroll = useCombinedScroll(morphRefresh.scrollProps.onScroll, homeScroll.onScroll);

  const sessions = useMemo(() => {
    let list = filterSessionsForStatusTab(rawSessions, activeTab);
    if (selectedDate) {
      list = list.filter((s: any) => sessionDayKey(s) === selectedDate);
    }
    return dedupeSessionsById(list);
  }, [rawSessions, activeTab, selectedDate]);

  const sessionDates = useMemo(() => {
    const dates = new Set<string>();
    const tabList = filterSessionsForStatusTab(rawSessions, activeTab);
    for (const s of tabList as any[]) {
      const key = sessionDayKey(s);
      if (key) dates.add(key);
    }
    return dates;
  }, [rawSessions, activeTab]);

  const tabCounts = useMemo(
    () => ({
      upcoming: dedupeSessionsById(
        filterSessionsForStatusTab(upcomingQuery.data ?? [], "upcoming")
      ).length,
      completed: dedupeSessionsById(
        filterSessionsForStatusTab(completedQuery.data ?? [], "completed")
      ).length,
      cancelled: dedupeSessionsById(
        filterSessionsForStatusTab(cancelledQuery.data ?? [], "cancelled")
      ).length,
    }),
    [upcomingQuery.data, completedQuery.data, cancelledQuery.data]
  );

  const listBottomPad = useFloatingTabBarBottomInset(space.md);

  type ListRow =
    | { type: "tabs"; key: string }
    | { type: "calendar"; key: string }
    | { type: "skeleton"; key: string }
    | { type: "error"; key: string }
    | { type: "empty"; key: string }
    | { type: "header"; key: string; label: string }
    | { type: "session"; key: string; session: any };

  const dayHeading = useCallback(
    (dayKey: string | null) => {
      if (!dayKey) return t("sessions.dayUnknown", { defaultValue: "Date to be confirmed" });
      const rel = dayRelation(dayKey);
      if (rel === "today") return t("sessions.today", { defaultValue: "Today" });
      if (rel === "tomorrow") return t("sessions.tomorrow", { defaultValue: "Tomorrow" });
      return formatDayKey(dayKey);
    },
    [t]
  );

  const listRows = useMemo<ListRow[]>(() => {
    /** Tabs are row 0 (sticky). The calendar and everything else scroll under them. */
    const rows: ListRow[] = [
      { type: "tabs", key: "tabs" },
      { type: "calendar", key: "calendar" },
    ];
    if (isLoading) {
      for (let i = 0; i < 3; i++) rows.push({ type: "skeleton", key: `sk-${i}` });
      return rows;
    }
    if (isError && rawSessions.length === 0) {
      rows.push({ type: "error", key: "error" });
      return rows;
    }
    if (sessions.length === 0) {
      rows.push({ type: "empty", key: "empty" });
      return rows;
    }
    for (const group of groupSessionsByDay(sessions)) {
      rows.push({ type: "header", key: `h-${group.dayKey ?? "none"}-${rows.length}`, label: dayHeading(group.dayKey) });
      for (const session of group.sessions) {
        rows.push({ type: "session", key: `s-${String(session._id ?? session.id ?? rows.length)}`, session });
      }
    }
    return rows;
  }, [sessions, dayHeading, isLoading, isError, rawSessions.length]);

  const sessionsEmpty = useMemo(
    () => (
      <EmptyState
        icon="calendar-outline"
        title={
          selectedDate
            ? t("sessions.emptyOnDate", { date: formatDayKey(selectedDate) })
            : t("sessions.emptyTab", { tab: t(TAB_LABEL_KEYS[activeTab]) })
        }
        description={
          selectedDate
            ? t("sessions.emptyDateHint")
            : activeTab === "upcoming"
              ? t("sessions.emptyUpcomingDescription")
              : activeTab === "cancelled"
                ? t("sessions.emptyCancelledDescription")
                : t("sessions.emptyTabDescription", { tab: t(TAB_LABEL_KEYS[activeTab]) })
        }
        actionLabel={
          activeTab === "upcoming"
            ? isTrainerOuter
              ? t("sessions.emptyCtaTrainer", { defaultValue: "Edit availability" })
              : t("sessions.emptyCtaTrainee", { defaultValue: "Find an Expert" })
            : undefined
        }
        onAction={
          activeTab === "upcoming"
            ? () => {
                try {
                  if (isTrainerOuter) {
                    outerNavigation.navigate("Home", {
                      screen: "ShellSurface",
                      params: { surfaceId: "trainerSchedule" },
                    });
                  } else {
                    outerNavigation.navigate("Home", {
                      screen: "DashboardFeature",
                      params: { featureId: "book-lesson" },
                    });
                  }
                } catch {
                  /* Older navigators — best effort. */
                }
              }
            : undefined
        }
      />
    ),
    [activeTab, isTrainerOuter, outerNavigation, selectedDate, t]
  );

  const renderSessionRow = useCallback(
    ({ item, index }: { item: ListRow; index: number }) => {
      switch (item.type) {
        case "tabs":
          return (
            <StickyBar>
              <SegmentedControl
                scrollable
                compact
                options={STATUS_TAB_KEYS.map((tab) => ({
                  key: tab.key,
                  label: t(tab.labelKey),
                  badge: tabCounts[tab.key] > 0 ? tabCounts[tab.key] : undefined,
                }))}
                value={activeTab}
                onChange={(key) => {
                  setActiveTab(key);
                  setSelectedDate(null);
                }}
                style={styles.segmentControl}
              />
            </StickyBar>
          );
        case "calendar":
          return (
            <View style={styles.rowPad}>
              <SessionsCalendar
                monthAnchor={monthAnchor}
                selectedDate={selectedDate}
                sessionDates={sessionDates}
                todayKey={todayKey}
                collapsed={calendarCollapsed}
                onToggleCollapsed={toggleCalendarCollapsed}
                onMonthChange={(delta) => {
                  setMonthAnchor((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
                }}
                onSelectDate={setSelectedDate}
              />
            </View>
          );
        case "skeleton":
          return (
            <View style={styles.rowPad}>
              <SessionRowSkeleton />
            </View>
          );
        case "error":
          return (
            <View style={styles.rowPad}>
              <EmptyState
                icon="cloud-offline-outline"
                title={t("sessions.errorTitle", { defaultValue: "Couldn't load sessions" })}
                description={t("sessions.errorBody", { defaultValue: "Check your connection and try again." })}
                actionLabel={t("common.retry", { defaultValue: "Retry" })}
                onAction={() => void refetch()}
              />
            </View>
          );
        case "empty":
          return <View style={styles.rowPad}>{sessionsEmpty}</View>;
        case "header":
          return (
            <View style={styles.rowPad}>
              <AppText variant="subtitle" accessibilityRole="header" style={styles.dayHeading}>
                {item.label}
              </AppText>
            </View>
          );
        default:
          return (
            <View style={styles.rowPad}>
              <SessionCard
                session={item.session}
                accountType={accountType}
                activeTab={activeTab}
                index={index}
                onSessionActionComplete={() => {
                  void refetch();
                }}
              />
            </View>
          );
      }
    },
    [
      accountType,
      activeTab,
      calendarCollapsed,
      tabCounts,
      monthAnchor,
      refetch,
      selectedDate,
      sessionDates,
      sessionsEmpty,
      styles,
      t,
      todayKey,
      toggleCalendarCollapsed,
    ]
  );

  return (
    <View style={styles.root}>
      <MorphRefreshHeader
        {...morphRefresh.headerProps}
        refreshing={morphRefresh.refreshing || isRefetching}
      />
      <FlashList
        ref={listScrollRef}
        data={listRows}
        getItemType={(row) => row.type}
        keyExtractor={(row) => row.key}
        renderItem={renderSessionRow}
        stickyHeaderIndices={[0]}
        onScroll={onSessionsScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: listBottomPad }}
        refreshControl={
          <RefreshControl
            refreshing={morphRefresh.refreshing || isRefetching}
            onRefresh={morphRefresh.onRefreshControl}
            tintColor={c.brand}
          />
        }
        ListHeaderComponent={
          <>
            {header}
            <View style={styles.rowPad}>
            {isError && rawSessions.length > 0 ? (
              <Banner
                tone="warning"
                title={t("sessions.refreshFailed", { defaultValue: "Couldn't refresh: showing your last sessions" })}
                action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void refetch() }}
              />
            ) : null}
            <LiveLessonDashboardBanners
              activeSessions={activeSessions}
              completedSessions={completedSessions}
              accountType={accountType}
              isTrainer={isTrainerOuter}
            />
            </View>
          </>
        }
        {...FLASHLIST_PERF_DEFAULTS}
      />
    </View>
  );
}

function useScreenStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";

  return useThemedStyles((palette) =>
    StyleSheet.create({
      flex: { flex: 1 },
      root: { flex: 1, backgroundColor: palette.background ?? palette.surface },
      center: { flex: 1, alignItems: "center", justifyContent: "center" },

      rowPad: { paddingHorizontal: space.md, paddingVertical: space.xs },
      segmentControl: { marginVertical: 0, marginHorizontal: 0 },

      list: { padding: space.md, gap: space.sm },

      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        padding: space.md,
        paddingBottom: space.sm,
        minHeight: 112,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        ...themedShadow("sm", isDark),
      },
      cardBody: { paddingBottom: space.sm, minHeight: 64 },
      agendaRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: 56,
      },
      /** Fixed left rail so time tiles and avatars share the same footprint. */
      leftRail: {
        width: 56,
        height: 56,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      },
      timeTileActive: {
        backgroundColor: palette.brandSubtle ?? palette.surfaceMuted,
      },
      timeTileClock: { color: palette.brandNavy ?? palette.text },
      timeTilePeriod: { ...typography.titleSm, color: palette.brandNavy ?? palette.text },
      timeTileMuted: { color: palette.textMuted },
      nameRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.xxs,
        minHeight: 28,
      },
      cardInfo: { flex: 1, minWidth: 0 },
      cardName: { color: palette.textHeading, flexShrink: 1 },
      cardRole: { marginTop: space.xxs },
      metaRow: { flexDirection: "row", alignItems: "center", gap: space.xs, marginTop: space.xxs },
      metaText: { flexShrink: 1 },
      outcomeRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        marginTop: space.sm,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: palette.dangerSubtle,
        borderRadius: radii.md,
      },
      outcomeText: { color: palette.dangerText, flex: 1 },

      earlyEndWrap: {
        marginTop: space.sm,
      },

      cardFooter: {
        marginTop: space.sm,
        paddingTop: space.sm,
        minHeight: layout.minTapTarget,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        gap: space.sm,
        alignItems: "stretch",
        justifyContent: "center",
      },
      footerRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      footerPrimary: { flex: 1 },
      moreBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: layout.minTapTarget / 2,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
      },
      joinHint: { textAlign: "center" },
      dayHeading: { color: palette.textHeading, paddingTop: space.md, paddingBottom: space.xxs },
    })
  );
}
