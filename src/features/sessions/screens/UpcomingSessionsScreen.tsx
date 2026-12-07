import * as SecureStore from "expo-secure-store";
import { TourTarget } from "../../onboarding/tour";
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
  Banner,
  EmptyState,
  MorphRefreshHeader,
  SessionRowSkeleton,
  StickyBar,
} from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefresh } from "../../../lib/refresh/useMorphRefresh";
import { radii, space, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchScheduledMeetings } from "../../home/api/homeApi";
import { useHomeScrollHandler } from "../../home/hooks/useHomeScrollHandler";
import { useHapticRefresh } from "../../../lib/refresh/useHapticRefresh";
import {
  dedupeSessionsById,
  filterSessionsForStatusTab,
  getSessionStart,
  isPendingBooking,
  isSessionInProgress,
  isSessionTerminalForUI,
} from "../../../lib/sessions/sessionUtils";
import { SessionsCalendar } from "../components/SessionsCalendar";
import { NextUpCard, SessionCard } from "../components/SessionListCards";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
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

/** Heading for a day group; falls back to a locale date for anything past tomorrow. */
function formatDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(
    new Date(y, m - 1, d)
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
    | { type: "session"; key: string; session: any; showDate?: boolean };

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

  /** Upcoming tab, no date filter: requests this Expert still has to answer. */
  const needsReply = useMemo(
    () =>
      isTrainerOuter && activeTab === "upcoming" && !selectedDate
        ? sessions.filter((s: any) => isPendingBooking(s) && !isSessionTerminalForUI(s))
        : [],
    [isTrainerOuter, sessions, activeTab, selectedDate]
  );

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
    const sessionKey = (session: any) => `s-${String(session._id ?? session.id ?? rows.length)}`;
    if (needsReply.length) {
      rows.push({
        type: "header",
        key: "h-needs-reply",
        label: t("sessions.needsReply"),
        count: needsReply.length,
      });
      for (const session of needsReply) {
        rows.push({ type: "session", key: sessionKey(session), session, showDate: true });
      }
    }
    if (nextUp) rows.push({ type: "hero", key: "hero", session: nextUp });
    const shownAbove = new Set<unknown>([nextUp, ...needsReply]);
    for (const group of groupSessionsByDay(sessions)) {
      const groupSessions = group.sessions.filter((s: any) => !shownAbove.has(s));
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
        rows.push({ type: "session", key: sessionKey(session), session });
      }
    }
    return rows;
  }, [sessions, nextUp, needsReply, calendarCollapsed, dayHeading, isLoading, isError, rawSessions.length, t]);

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
                showDate={item.showDate}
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
            <TourTarget id="sessions.header">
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
            </TourTarget>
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
      dayHeadingText: { flex: 1, minWidth: 0 },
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
