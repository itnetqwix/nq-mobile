import * as SecureStore from "expo-secure-store";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import {
  EmptyState,
  MorphRefreshHeader,
  Pill,
  SegmentedControl,
  SessionRowSkeleton,
  SkeletonGroup,
} from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefresh } from "../../../lib/refresh/useMorphRefresh";
import { radii, space, typography, useTheme, useThemeColors, useThemedStyles, themedShadow } from "../../../theme";
import { getS3ImageUrl } from "../../../lib/imageUtils";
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
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { LiveLessonDashboardBanners } from "../../calling/components/LiveLessonDashboardBanners";
import { Icon } from "@/components/ui";

const CALENDAR_COLLAPSED_KEY = "nq.sessions-calendar-collapsed";

const STATUS_TAB_KEYS = [
  { key: "upcoming", labelKey: "sessions.tabUpcoming" },
  { key: "confirmed", labelKey: "sessions.tabConfirmed" },
  { key: "completed", labelKey: "sessions.tabCompleted" },
  { key: "cancelled", labelKey: "sessions.tabCancelled" },
] as const;

type StatusTab = (typeof STATUS_TAB_KEYS)[number]["key"];

type SessionsTabLabelKey =
  | "sessions.tabUpcoming"
  | "sessions.tabConfirmed"
  | "sessions.tabCompleted"
  | "sessions.tabCancelled";

const TAB_LABEL_KEYS: Record<StatusTab, SessionsTabLabelKey> = {
  upcoming: "sessions.tabUpcoming",
  confirmed: "sessions.tabConfirmed",
  completed: "sessions.tabCompleted",
  cancelled: "sessions.tabCancelled",
};

function Avatar({
  uri,
  name,
  size = 52,
  styles,
}: {
  uri?: string;
  name?: string;
  size?: number;
  styles: ReturnType<typeof useScreenStyles>;
}) {
  const [failed, setFailed] = React.useState(false);
  const url = getS3ImageUrl(uri);
  if (!url || failed) {
    return (
      <View
        style={[
          styles.avatarFallback,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Text style={[styles.avatarInitial, { fontSize: size * 0.38 }]}>
          {(name ?? "?")[0]?.toUpperCase()}
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: url }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      onError={() => setFailed(true)}
    />
  );
}

function StatusBadge({ status }: { status?: string }) {
  const label = (status ?? "upcoming").charAt(0).toUpperCase() + (status ?? "upcoming").slice(1);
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

/** Agenda time tile — “2:00” / “PM”, same 12-hour clock as the website. */
function sessionTimeTile(session: any): { clock: string; period: string } | null {
  const start = getSessionStart(session);
  if (!start || !Number.isFinite(start.getTime())) return null;
  const hours = start.getHours();
  const minutes = start.getMinutes();
  const period = hours >= 12 ? "PM" : "AM";
  const h12 = hours % 12 || 12;
  return {
    clock: `${h12}:${String(minutes).padStart(2, "0")}`,
    period,
  };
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
  const isRejoin = joinEnabled && !canJoinSession(session);
  const showEarlyEnd =
    activeTab === "confirmed" &&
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

  return (
    <FadeInView index={index}>
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.cardBody, pressed && { opacity: 0.92 }]}
        onPress={() => openSession(session)}
      >
      {/* Stitch agenda row: time tile + identity + status */}
      <View style={styles.agendaRow}>
        {timeTile ? (
          <View style={[styles.timeTile, joinEnabled && styles.timeTileActive]}>
            <Text style={[styles.timeTileClock, !joinEnabled && styles.timeTileMuted]}>
              {timeTile.clock}
            </Text>
            <Text style={[styles.timeTilePeriod, !joinEnabled && styles.timeTileMuted]}>
              {timeTile.period}
            </Text>
          </View>
        ) : (
          <Avatar uri={other?.profile_picture} name={name} size={56} styles={styles} />
        )}
        <View style={styles.cardInfo}>
          <View style={styles.nameRow}>
            {timeTile ? (
              <Avatar uri={other?.profile_picture} name={name} size={28} styles={styles} />
            ) : null}
            <Text style={styles.cardName} numberOfLines={1}>
              {name}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Icon
              name={instant ? "flash" : "videocam-outline"}
              size={14}
              color={instant ? c.brandAccent : c.textMuted}
            />
            <Text style={styles.metaText} numberOfLines={1}>
              {instant
                ? t("sessions.instantLesson")
                : dateLabel}
              {!!timeLabel && !timeTile ? ` · ${timeLabel}` : ""}
              {!!session.category ? ` · ${session.category}` : ""}
            </Text>
          </View>
          <Text style={styles.cardRole}>{theirRole}</Text>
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
          <Icon name="information-circle-outline" size={14} color={c.danger} />
          <Text style={styles.outcomeText}>{outcomeLabel}</Text>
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
        ) : null}
        {compactCta === "review" ? (
          <Pressable
            style={({ pressed }) => [styles.ctaPill, styles.ctaPillPrimary, pressed && { opacity: 0.9 }]}
            onPress={() => openSession(session)}
          >
            <Text style={styles.ctaPillPrimaryText}>{t("sessions.reviewAndConfirm")}</Text>
          </Pressable>
        ) : null}
        {compactCta === "join" ? (
          <>
            <Pressable
              style={({ pressed }) => [
                styles.ctaPill,
                joinEnabled ? styles.ctaPillPrimary : styles.ctaPillOutline,
                !joinEnabled && styles.ctaPillDisabled,
                pressed && joinEnabled && { opacity: 0.9 },
              ]}
              onPress={handleJoin}
              disabled={!joinEnabled}
            >
              <Icon
                name="videocam"
                size={16}
                color={joinEnabled ? c.brandTextOn : c.textMuted}
              />
              <Text
                style={joinEnabled ? styles.ctaPillPrimaryText : styles.ctaPillOutlineText}
              >
                {isRejoin
                  ? t("sessions.rejoinSession", "Rejoin session")
                  : t("sessions.joinSession")}
              </Text>
            </Pressable>
            {!joinEnabled ? (
              <Text style={styles.joinHint}>
                {getJoinDisabledReason(session) || t("sessions.joinOpensLater")}
              </Text>
            ) : null}
            {!joinEnabled && !instant && session.start_time ? (
              <Pressable
                style={({ pressed }) => [styles.ctaPill, styles.ctaPillOutline, pressed && { opacity: 0.9 }]}
                onPress={() =>
                  void addSessionToCalendar(String(session._id ?? session.id ?? ""), {
                    title: t("sessions.calendarTitle", {
                      name,
                      defaultValue: "NetQwix lesson with {{name}}",
                    }),
                    startsAt: session.start_time,
                    endsAt: session.end_time || undefined,
                    description: t("sessions.calendarDetails", {
                      defaultValue: "Open NetQwix a few minutes before the start time to join.",
                    }),
                  })
                }
              >
                <Icon name="calendar-outline" size={16} color={c.textMuted} />
                <Text style={styles.ctaPillOutlineText}>
                  {t("sessions.addToCalendar", { defaultValue: "Add to calendar" })}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
        {compactCta === "details" ? (
          <Pressable
            style={({ pressed }) => [styles.ctaPill, styles.ctaPillOutline, pressed && { opacity: 0.9 }]}
            onPress={() => openSession(session)}
          >
            <Text style={styles.ctaPillOutlineText}>
              {terminal ? t("sessions.viewBookingDetails") : t("sessions.details", { defaultValue: "Details" })}
            </Text>
          </Pressable>
        ) : null}
        {traineeCanCancel ? (
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.ctaPill, styles.ctaPillDanger, pressed && { opacity: 0.9 }]}
            onPress={() => openSession(session, { intent: "cancel" })}
          >
            <Icon name="close-circle-outline" size={16} color={c.danger} />
            <Text style={styles.ctaPillDangerText}>
              {pending
                ? t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" })
                : t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" })}
            </Text>
          </Pressable>
        ) : null}
        {rebookStartIso && other?._id ? (
          <Pressable
            style={({ pressed }) => [styles.ctaPill, styles.ctaPillPrimary, pressed && { opacity: 0.9 }]}
            onPress={() =>
              navigateToBookTrainer(String(other._id), {
                startIso: rebookStartIso,
                durationMinutes: Number(session.duration ?? session.lesson_duration) || undefined,
              })
            }
          >
            <Text style={styles.ctaPillPrimaryText}>
              {t("sessions.bookSameTimeNextWeek", { defaultValue: "Book same time next week" })}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
    </FadeInView>
  );
}

function isSameDay(dateStr: string | undefined, target: string): boolean {
  if (!dateStr) return false;
  try {
    const d = new Date(dateStr);
    return d.toISOString().slice(0, 10) === target || dateStr.slice(0, 10) === target;
  } catch {
    return false;
  }
}

export function UpcomingSessionsScreen() {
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
        if (v === "1") setCalendarCollapsed(true);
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

  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);

  /**
   * Active tabs (upcoming/confirmed) merge both statuses because the backend may
   * file an active instant lesson under either bucket depending on whether the
   * trainer joined yet. This ensures rejoinable instant lessons always surface
   * regardless of server-side bookkeeping.
   */
  const { data: rawSessions = [], isLoading, refetch } = useQuery({
    queryKey: queryKeys.sessions.list(activeTab),
    queryFn: async () => {
      if (activeTab === "upcoming" || activeTab === "confirmed") {
        const [upcoming, confirmed] = await Promise.all([
          fetchScheduledMeetings("upcoming").catch(() => []),
          fetchScheduledMeetings("confirmed").catch(() => []),
        ]);
        return dedupeSessionsById([...upcoming, ...confirmed]);
      }
      return fetchScheduledMeetings(activeTab);
    },
    staleTime: 60_000,
  });

  const { data: completedSessions = [] } = useQuery({
    queryKey: queryKeys.sessions.completed,
    queryFn: () => fetchScheduledMeetings("completed"),
    staleTime: 120_000,
  });

  const activeSessions = useMemo(
    () => rawSessions.filter((s: Record<string, unknown>) => isSessionInProgress(s)),
    [rawSessions]
  );

  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  /** Pull-to-refresh haptics — tick on trigger, success/error on resolve. */
  const { refreshing: isRefetching, onRefresh: onRefreshSessions } = useHapticRefresh(refetch);

  const morphRefresh = useMorphRefresh({ onRefresh: onRefreshSessions });
  const onSessionsScroll = useCombinedScroll(morphRefresh.scrollProps.onScroll, homeScroll.onScroll);

  const sessions = useMemo(() => {
    let list = filterSessionsForStatusTab(rawSessions, activeTab);
    if (selectedDate) {
      list = list.filter((s: any) => isSameDay(s.booked_date, selectedDate));
    }
    return dedupeSessionsById(list);
  }, [rawSessions, activeTab, selectedDate]);

  const sessionDates = useMemo(() => {
    const dates = new Set<string>();
    const tabList = filterSessionsForStatusTab(rawSessions, activeTab);
    for (const s of tabList as any[]) {
      if (s.booked_date) {
        try {
          const key = new Date(s.booked_date).toISOString().slice(0, 10);
          dates.add(key);
        } catch { /* skip invalid */ }
      }
    }
    return dates;
  }, [rawSessions, activeTab]);

  const listBottomPad = useFloatingTabBarBottomInset(space.md);

  const renderSessionRow = useCallback(
    ({ item, index }: { item: any; index: number }) => (
      <SessionCard
        session={item}
        accountType={accountType}
        activeTab={activeTab}
        index={index}
        onSessionActionComplete={() => {
          void refetch();
        }}
      />
    ),
    [accountType, activeTab, refetch]
  );

  const sessionsEmpty = useMemo(
    () => (
      <EmptyState
        icon="calendar-outline"
        title={
          selectedDate
            ? t("sessions.emptyOnDate", { date: selectedDate })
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

  return (
    <View style={styles.root}>
      <MorphRefreshHeader
        {...morphRefresh.headerProps}
        refreshing={morphRefresh.refreshing || isRefetching}
      />
      <View style={styles.tabsScroll}>
        <SegmentedControl
          scrollable
          compact
          options={STATUS_TAB_KEYS.map((tab) => ({
            key: tab.key,
            label: t(tab.labelKey),
          }))}
          value={activeTab}
          onChange={(key) => {
            setActiveTab(key);
            setSelectedDate(null);
            listScrollRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          style={styles.segmentControl}
        />
      </View>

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

      {isLoading ? (
        /** Session-row shape skeleton: avatar + 3 stacked lines + CTA pill,
         *  mirroring the upcoming session card so the page doesn't jolt. */
        <SkeletonGroup
          count={3}
          gap={space.sm}
          renderRow={() => <SessionRowSkeleton />}
          style={styles.list}
        />
      ) : (
        <FlashList
          ref={listScrollRef}
          data={sessions}
          keyExtractor={flatListKeyExtractor}
          renderItem={renderSessionRow}
          onScroll={onSessionsScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.list,
            { flexGrow: 1, paddingBottom: listBottomPad },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={morphRefresh.refreshing || isRefetching}
              onRefresh={morphRefresh.onRefreshControl}
              tintColor={c.brand}
            />
          }
          ListEmptyComponent={sessionsEmpty}
          ListHeaderComponent={
            <LiveLessonDashboardBanners
              activeSessions={activeSessions}
              completedSessions={completedSessions}
              accountType={accountType}
              isTrainer={isTrainerOuter}
            />
          }
          {...FLASHLIST_PERF_DEFAULTS}
        />
      )}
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

      tabsScroll: {
        backgroundColor: "transparent",
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
      },
      segmentControl: { marginVertical: 0, marginHorizontal: 0 },

      list: { padding: space.md, gap: space.sm },

      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        padding: space.md,
        paddingBottom: space.sm,
        borderWidth: 1,
        borderColor: palette.border,
        ...themedShadow("sm", isDark),
      },
      cardBody: { paddingBottom: space.sm },
      agendaRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      timeTile: {
        width: 56,
        height: 56,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
        alignItems: "center",
        justifyContent: "center",
      },
      timeTileActive: {
        backgroundColor: palette.brandSubtle ?? palette.surfaceMuted,
      },
      timeTileClock: {
        fontSize: 11,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
      },
      timeTilePeriod: {
        ...typography.titleSm,
        fontSize: 18,
        lineHeight: 22,
        color: palette.brandNavy ?? palette.text,
        fontWeight: "700",
      },
      timeTileMuted: {
        color: palette.textMuted,
        opacity: 0.7,
      },
      nameRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: 2,
      },
      cardInfo: { flex: 1, minWidth: 0 },
      cardName: { ...typography.subtitle, color: palette.text, fontWeight: "700", flexShrink: 1 },
      cardRole: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
      metaText: { ...typography.bodySm, color: palette.textMuted, flexShrink: 1 },
      outcomeRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: space.sm,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: palette.dangerSubtle,
        borderRadius: radii.sm,
      },
      outcomeText: { ...typography.caption, color: palette.danger, flex: 1 },

      earlyEndWrap: {
        marginTop: space.sm,
      },

      cardFooter: {
        marginTop: space.sm,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        gap: space.sm,
        alignItems: "stretch",
      },
      ctaPill: {
        minHeight: 40,
        borderRadius: radii.pill,
        paddingHorizontal: space.lg,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
      },
      ctaPillPrimary: {
        backgroundColor: palette.brandNavy,
      },
      ctaPillPrimaryText: {
        ...typography.label,
        fontWeight: "700",
        color: palette.brandTextOn,
        fontSize: 13,
      },
      ctaPillOutline: {
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: "transparent",
      },
      ctaPillOutlineText: {
        ...typography.label,
        fontWeight: "700",
        color: palette.textMuted,
        fontSize: 13,
      },
      ctaPillDisabled: { opacity: 0.55 },
      ctaPillDanger: {
        minHeight: 44,
        borderWidth: 1,
        borderColor: palette.danger,
        backgroundColor: palette.dangerSubtle,
      },
      ctaPillDangerText: {
        ...typography.label,
        fontWeight: "700",
        color: palette.danger,
        fontSize: 13,
      },
      joinHint: {
        ...typography.caption,
        color: palette.textMuted,
        textAlign: "center",
      },

      avatarFallback: {
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { color: palette.brandTextOn, fontWeight: "700" },
    })
  );
}
