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
  ScrollView,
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

function startsInLabel(session: any, t: (k: string, o?: any) => string): string {
  const start = getSessionStart(session);
  if (!start) return "";
  const mins = Math.round((start.getTime() - Date.now()) / 60000);
  if (mins <= 0) return t("sessions.startingNow", { defaultValue: "Starting now" });
  if (mins < 60) return t("sessions.startsInMin", { defaultValue: "Starts in {{n}} min", n: mins });
  const h = Math.floor(mins / 60);
  if (h < 24) {
    const m = mins % 60;
    return t("sessions.startsInHours", {
      defaultValue: m ? "Starts in {{h}}h {{m}}m" : "Starts in {{h}}h",
      h,
      m,
    });
  }
  return "";
}

/** The one lesson that matters next: bold, with the single action you'd want. */
function NextUpCard({ session, accountType }: { session: any; accountType: string | null }) {
  const { t } = useAppTranslation();
  const styles = useScreenStyles();
  const c = useThemeColors();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { openSession } = useSessionBooking();
  const isTrainer = accountType === AccountType.TRAINER;
  const other = getOtherParty(session, isTrainer);
  const name = other?.fullname || other?.fullName || t("sessions.unknown");
  const instant = isInstantLesson(session);
  const { dateLabel, timeLabel } = formatSessionWhen(session);
  const enter = canEnterLesson(session);
  const startsIn = startsInLabel(session, t);
  const lessonId = session._id ?? session.id;
  return (
    <Pressable
      onPress={() => openSession(session)}
      style={({ pressed }) => [styles.heroCard, pressed && { opacity: 0.95 }]}
      accessibilityRole="button"
      accessibilityLabel={`${t("sessions.nextUp", { defaultValue: "Next up" })}: ${name}`}
    >
      <View style={styles.heroTop}>
        <View style={styles.heroBadge}>
          <Icon name={instant ? "flash" : "time-outline"} size={13} color={c.brandTextOn} />
          <AppText variant="captionStrong" style={{ color: c.brandTextOn }}>
            {t("sessions.nextUp", { defaultValue: "Next up" })}
          </AppText>
        </View>
        {startsIn ? (
          <AppText variant="captionStrong" style={styles.heroStarts}>
            {startsIn}
          </AppText>
        ) : null}
      </View>
      <View style={styles.heroBody}>
        <Avatar user={other} uri={other?.profile_picture} name={name} size="lg" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="titleMd" style={styles.heroName} numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="bodySm" style={styles.heroWhen} numberOfLines={2}>
            {instant ? t("sessions.instantLesson") : `${dateLabel}${timeLabel ? ` · ${timeLabel}` : ""}`}
          </AppText>
        </View>
      </View>
      {enter ? (
        <Pressable
          onPress={() => {
            if (lessonId) navigation.navigate("Meeting", { lessonId: String(lessonId) });
          }}
          style={({ pressed }) => [styles.heroJoin, pressed && { opacity: 0.9 }]}
          accessibilityRole="button"
          accessibilityLabel={t("sessions.joinSession")}
        >
          <Icon name="videocam" size={18} color={c.brandNavy} />
          <AppText variant="labelStrong" style={{ color: c.brandNavy }}>
            {shouldShowRejoin(session) ? t("sessions.rejoinSession", "Rejoin Now") : t("sessions.joinSession")}
          </AppText>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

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
        <Avatar user={other} uri={other?.profile_picture} name={name} size="lg" />
        <View style={styles.cardInfo}>
          <AppText variant="subtitle" style={styles.cardName} numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.cardRole} numberOfLines={1}>
            {theirRole}
            {!!session.category ? ` · ${session.category}` : ""}
          </AppText>
          <View style={[styles.timeRow, joinEnabled && styles.timeRowActive]}>
            <Icon
              name={instant ? "flash" : "time-outline"}
              size={14}
              color={joinEnabled || instant ? c.brandAccent : c.textMuted}
            />
            <AppText
              variant="bodySm"
              style={[styles.timeText, joinEnabled && { color: c.brandAccent }]}
              numberOfLines={1}
            >
              {instant
                ? t("sessions.instantLesson")
                : timeTile && timeLabel
                  ? timeLabel
                  : `${dateLabel}${timeLabel ? ` · ${timeLabel}` : ""}`}
            </AppText>
          </View>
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

      {compactCta === "instantActions" ? (
        <View style={styles.cardFooter}>
          <InstantLessonSessionActions
            session={session}
            layout="row"
            size="md"
            onActionComplete={onSessionActionComplete}
          />
        </View>
      ) : compactCta === "review" ||
        (compactCta === "join" && joinEnabled) ||
        rebookAction ||
        secondary.length > 0 ||
        (compactCta === "join" && !joinEnabled) ? (
        <View style={styles.cardFooter}>
          <View style={styles.footerPrimary}>
            {compactCta === "review" ? (
              <Button label={t("sessions.reviewAndConfirm")} onPress={() => openSession(session)} />
            ) : compactCta === "join" && joinEnabled ? (
              <Button
                label={joinLabel}
                leftIcon="videocam"
                onPress={handleJoin}
              />
            ) : rebookAction ? (
              <Button
                label={t("sessions.bookSameTimeNextWeek", { defaultValue: "Book same time next week" })}
                variant="secondary"
                onPress={rebookAction}
              />
            ) : compactCta === "join" ? (
              <View style={styles.hintRow}>
                <Icon name="information-circle-outline" size={16} color={c.textMuted} />
                <AppText variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={2}>
                  {getJoinDisabledReason(session) || t("sessions.joinOpensLater")}
                </AppText>
              </View>
            ) : (
              <View />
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
      ) : null}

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
    | { type: "hero"; key: string; session: any }
    | { type: "skeleton"; key: string }
    | { type: "error"; key: string }
    | { type: "empty"; key: string }
    | { type: "header"; key: string; label: string; sub?: string; count: number }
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

  /** Upcoming tab, no date filter: the soonest confirmed, not-yet-finished lesson. */
  const nextUp = useMemo(() => {
    if (activeTab !== "upcoming" || selectedDate) return null;
    const candidates = sessions.filter(
      (s: any) => !isPendingBooking(s) && !isSessionTerminalForUI(s) && getSessionStart(s)
    );
    if (!candidates.length) return null;
    return [...candidates].sort(
      (a: any, b: any) => getSessionStart(a)!.getTime() - getSessionStart(b)!.getTime()
    )[0];
  }, [sessions, activeTab, selectedDate]);

  const listRows = useMemo<ListRow[]>(() => {
    /** Tabs are row 0 (sticky). The calendar and everything else scroll under them. */
    const rows: ListRow[] = [{ type: "tabs", key: "tabs" }];
    if (!calendarCollapsed) rows.push({ type: "calendar", key: "calendar" });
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
    if (nextUp) rows.push({ type: "hero", key: "hero", session: nextUp });
    for (const group of groupSessionsByDay(sessions)) {
      const groupSessions = nextUp
        ? group.sessions.filter((s: any) => s !== nextUp)
        : group.sessions;
      if (groupSessions.length === 0) continue;
      rows.push({
        type: "header",
        key: `h-${group.dayKey ?? "none"}-${rows.length}`,
        label: dayHeading(group.dayKey),
        sub:
          group.dayKey && dayRelation(group.dayKey) !== "other"
            ? formatDayKey(group.dayKey)
            : undefined,
        count: groupSessions.length,
      });
      for (const session of groupSessions) {
        rows.push({ type: "session", key: `s-${String(session._id ?? session.id ?? rows.length)}`, session });
      }
    }
    return rows;
  }, [sessions, nextUp, calendarCollapsed, dayHeading, isLoading, isError, rawSessions.length]);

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
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pillRow}
              >
                {STATUS_TAB_KEYS.map((tab) => {
                  const on = activeTab === tab.key;
                  const count = tabCounts[tab.key];
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => {
                        setActiveTab(tab.key);
                        setSelectedDate(null);
                      }}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [
                        styles.pill,
                        on && styles.pillOn,
                        pressed && !on && { opacity: 0.85 },
                      ]}
                    >
                      <AppText
                        variant="labelStrong"
                        style={{ color: on ? c.brandTextOn : c.textSecondary }}
                      >
                        {t(tab.labelKey)}
                      </AppText>
                      {count > 0 ? (
                        <View style={[styles.pillCount, on && styles.pillCountOn]}>
                          <AppText
                            variant="captionStrong"
                            style={{ color: on ? c.brandNavy : c.textMuted }}
                          >
                            {count}
                          </AppText>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </StickyBar>
          );
        case "hero":
          return (
            <View style={styles.rowPad}>
              <NextUpCard session={item.session} accountType={accountType} />
            </View>
          );
        case "calendar":
          return (
            <View style={styles.rowPad}>
              <SessionsCalendar
                monthAnchor={monthAnchor}
                selectedDate={selectedDate}
                sessionDates={sessionDates}
                todayKey={todayKey}
                collapsed={false}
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
            <View style={[styles.rowPad, styles.dayHeadingRow]}>
              <View style={styles.dayHeadingText}>
                <AppText variant="titleSm" accessibilityRole="header" style={styles.dayHeading}>
                  {item.label}
                </AppText>
                {item.sub ? (
                  <AppText variant="caption" tone="muted">
                    {item.sub}
                  </AppText>
                ) : null}
              </View>
              <AppText variant="caption" tone="muted">
                {t("sessions.dayCount", {
                  count: item.count,
                  defaultValue: item.count === 1 ? "{{count}} lesson" : "{{count}} lessons",
                })}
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
            <View style={[styles.rowPad, styles.titleRow]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="titleLg" style={styles.pageTitle}>
                  {t("sessions.pageTitle", { defaultValue: "Sessions" })}
                </AppText>
                <AppText variant="bodySm" tone="muted" numberOfLines={1}>
                  {tabCounts.upcoming > 0
                    ? t("sessions.pageSubtitle", {
                        count: tabCounts.upcoming,
                        defaultValue: "{{count}} coming up",
                      })
                    : t("sessions.pageSubtitleEmpty", { defaultValue: "Nothing scheduled yet" })}
                </AppText>
              </View>
              <Pressable
                onPress={toggleCalendarCollapsed}
                style={({ pressed }) => [
                  styles.calendarBtn,
                  !calendarCollapsed && styles.calendarBtnOn,
                  pressed && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: !calendarCollapsed }}
                accessibilityLabel={t("sessions.toggleCalendar", { defaultValue: "Show calendar" })}
              >
                <Icon
                  name="calendar-outline"
                  size={20}
                  color={calendarCollapsed ? c.brandNavy : c.brandTextOn}
                />
              </Pressable>
            </View>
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
      titleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
      },
      pageTitle: { color: palette.textHeading },
      calendarBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        alignItems: "center",
        justifyContent: "center",
      },
      calendarBtnOn: { backgroundColor: palette.brandNavy, borderColor: palette.brandNavy },
      pillRow: { flexGrow: 1, flexDirection: "row", gap: space.sm, paddingVertical: space.sm },
      pill: {
        flexGrow: 1,
        flexShrink: 0,
        minHeight: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
      },
      pillOn: { backgroundColor: palette.brandNavy },
      pillCount: {
        minWidth: 20,
        paddingHorizontal: 6,
        borderRadius: 10,
        alignItems: "center",
        backgroundColor: palette.surfaceElevated,
      },
      pillCountOn: { backgroundColor: palette.brandTextOn },
      heroCard: {
        backgroundColor: palette.brandNavy,
        borderRadius: radii.xl,
        padding: space.md,
        gap: space.md,
      },
      heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
      heroBadge: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        paddingHorizontal: space.sm,
        paddingVertical: 4,
        borderRadius: radii.pill,
        backgroundColor: "rgba(255,255,255,0.16)",
      },
      heroStarts: { color: palette.brandTextOn, opacity: 0.85 },
      heroBody: { flexDirection: "row", alignItems: "center", gap: space.md },
      heroName: { color: palette.brandTextOn },
      heroWhen: { color: palette.brandTextOn, opacity: 0.85, marginTop: 2 },
      heroJoin: {
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        borderRadius: radii.pill,
        backgroundColor: palette.brandTextOn,
      },
      dayHeadingText: { flex: 1, minWidth: 0 },
      hintRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
      segmentControl: { marginVertical: 0, marginHorizontal: 0 },

      list: { padding: space.md, gap: space.sm },

      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        padding: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      cardBody: {},
      agendaRow: {
        flexDirection: "row",
        alignItems: "flex-start",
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
      cardRole: { marginTop: 2 },
      timeRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        marginTop: space.xs,
        alignSelf: "flex-start",
        paddingVertical: 2,
        paddingHorizontal: space.sm,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
      },
      timeRowActive: { backgroundColor: palette.brandAccentSubtle ?? palette.brandSubtle },
      timeText: { color: palette.textSecondary, fontWeight: "600", flexShrink: 1 },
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
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      footerPrimary: { flex: 1, minWidth: 0 },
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
      dayHeadingRow: {
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
        paddingTop: space.md,
      },
      dayHeading: { color: palette.textHeading },
    })
  );
}
