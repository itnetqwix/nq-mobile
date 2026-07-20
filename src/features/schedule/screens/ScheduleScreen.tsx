import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import React, { useCallback, useMemo, useState } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AccountType } from "../../../constants/accountType";
import { Button, EmptyState, MorphRefreshHeader, Pill, TrainerScheduleSkeleton, SegmentedControl } from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { TabScreenShell } from "../../../lib/layout";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchTrainerSlots } from "../../home/api/homeApi";
import { UpcomingSessionsScreen } from "../../sessions/screens/UpcomingSessionsScreen";
import type { MainTabScreenProps } from "../../../navigation/types";
import { floatingTabBarBottomInset } from "../../../navigation/FloatingTabBar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CoachMark } from "../../onboarding";
import { useHomeScrollHandler } from "../../home/hooks/useHomeScrollHandler";
import { TrainerAvailabilityCalendarPreview } from "../../dashboard/components/trainer/TrainerAvailabilityCalendarPreview";

const WEEK_ORDER = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

function normDay(d: string): string {
  return String(d || "")
    .trim()
    .toLowerCase();
}

function titleDay(day: string, t: (key: string) => string): string {
  const n = normDay(day);
  if (!n) return t("schedule.dayFallback");
  const key = `schedule.days.${n}`;
  const translated = t(key);
  return translated !== key ? translated : n.charAt(0).toUpperCase() + n.slice(1);
}

type DaySection = {
  title: string;
  data: { start_time?: string; end_time?: string }[];
};

function TrainerSchedule() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const { user } = useAuth();
  const homeScroll = useHomeScrollHandler();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const insets = useSafeAreaInsets();
  const trainerTz =
    typeof user?.time_zone === "string" && user.time_zone.trim()
      ? user.time_zone.trim()
      : "America/New_York";
  const listPadBottom = useMemo(
    () => floatingTabBarBottomInset(insets.bottom) + space.md,
    [insets.bottom]
  );
  const { data: inventory = [], isLoading, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.trainer.slots,
    queryFn: fetchTrainerSlots,
    staleTime: 60_000,
  });

  const sections: DaySection[] = useMemo(() => {
    const avail = Array.isArray(inventory) ? inventory : [];
    return WEEK_ORDER.map((day) => {
      const row = avail.find((d: any) => normDay(d?.day) === day);
      const slots = Array.isArray(row?.slots) ? row!.slots : [];
      return { title: titleDay(day, t), data: slots };
    }).filter((s) => s.data.length > 0);
  }, [inventory, t]);

  const openScheduleEditor = useCallback(() => {
    try {
      navigation.navigate("Home", {
        screen: "ShellSurface",
        params: { surfaceId: "trainerSchedule" },
      });
    } catch {
      /* fallback if nested nav doesn't resolve */
    }
  }, [navigation]);

  const morph = useMorphRefreshBundle(refetch, isRefetching);
  const onScheduleScroll = useCombinedScroll(morph.onMorphScroll, homeScroll.onScroll);

  if (isLoading) {
    return <TrainerScheduleSkeleton />;
  }

  return (
    <View style={styles.flex}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t("schedule.mySchedule")}</Text>
        </View>
        <CoachMark
          id="schedule.editAvailability.v1"
          title={t("coachMarks.scheduleEdit.title", {
            defaultValue: "Publish your availability",
          })}
          description={t("coachMarks.scheduleEdit.description", {
            defaultValue: "Add weekly slots so enthusiasts can book you. Empty calendars don't show up in browse.",
          })}
          icon="create"
          placement="bottom"
        >
          <Button
            label={t("schedule.editSchedule")}
            leftIcon="create-outline"
            onPress={openScheduleEditor}
            size="sm"
            fullWidth={false}
          />
        </CoachMark>
      </View>

      <MorphRefreshHeader {...morph.headerProps} />
      <SectionList
        ListHeaderComponent={
          <View style={styles.calendarSection}>
            <TrainerAvailabilityCalendarPreview
              inventory={Array.isArray(inventory) ? inventory : []}
              trainerTz={trainerTz}
            />
            {sections.length > 0 ? (
              <Text style={styles.weeklyHeading}>{t("schedule.weeklyPattern")}</Text>
            ) : null}
          </View>
        }
        sections={sections}
        keyExtractor={(item, index) => `${item.start_time}-${item.end_time}-${index}`}
        onScroll={onScheduleScroll}
        scrollEventThrottle={morph.scrollEventThrottle}
        refreshControl={
          <RefreshControl
            refreshing={morph.refreshing}
            onRefresh={morph.onRefreshControl}
            tintColor={c.brandNavy}
          />
        }
        contentContainerStyle={
          sections.length === 0
            ? styles.listEmptyGrow
            : [styles.listContent, { paddingBottom: listPadBottom }]
        }
        renderSectionHeader={({ section: { title } }) => (
          <Text style={styles.sectionTitle}>{title}</Text>
        )}
        renderItem={({ item, index }) => (
          <FadeInView index={index}>
            <View style={styles.slotCard}>
              <Ionicons name="time-outline" size={20} color={c.brandNavy} />
              <Text style={styles.slotTime}>
                {t("schedule.timeRange", {
                  start: item.start_time ?? t("schedule.timePlaceholder"),
                  end: item.end_time ?? t("schedule.timePlaceholder"),
                })}
              </Text>
              <Pill label={t("schedule.available")} tone="success" />
            </View>
          </FadeInView>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="calendar-outline"
            title={t("schedule.noWeeklySlots")}
            description={t("schedule.noWeeklySlotsDescription")}
            actionLabel={t("schedule.editSchedule")}
            onAction={openScheduleEditor}
          />
        }
      />
    </View>
  );
}

type TrainerSegment = "sessions" | "availability";

/** Same UI as the Schedule bottom tab — use from dashboard deep links for parity. */
export function TrainerScheduleTabs() {
  const { t  } = useAppTranslation();
  const styles = useStyles();
  const [segment, setSegment] = useState<TrainerSegment>("sessions");

  return (
    <View style={styles.flex}>
      <View style={styles.pageHero}>
        <Text style={styles.pageTitle}>
          {segment === "sessions"
            ? t("schedule.mySessions")
            : t("schedule.availability")}
        </Text>
        <Text style={styles.pageSub}>
          {segment === "sessions"
            ? t("schedule.sessionsSub", {
                defaultValue: "Upcoming lessons, history, and live joins in one place.",
              })
            : t("schedule.availabilitySub", {
                defaultValue: "Publish weekly windows so enthusiasts can book you.",
              })}
        </Text>
      </View>
      <SegmentedControl
        options={[
          { key: "sessions", label: t("schedule.mySessions") },
          { key: "availability", label: t("schedule.availability") },
        ]}
        value={segment}
        onChange={setSegment}
      />
      {segment === "sessions" ? (
        <View style={styles.segmentBody}>
          <UpcomingSessionsScreen />
        </View>
      ) : (
        <TrainerSchedule />
      )}
    </View>
  );
}

export function ScheduleScreen(_props: MainTabScreenProps<"Schedule">) {
  const { accountType } = useAuth();
  const { t  } = useAppTranslation();
  const styles = useStyles();
  if (accountType === AccountType.TRAINER) {
    return (
      <TabScreenShell clearFloatingTabBar={false}>
        <TrainerScheduleTabs />
      </TabScreenShell>
    );
  }
  return (
    <TabScreenShell clearFloatingTabBar={false}>
      <View style={styles.flex}>
        <View style={styles.pageHero}>
          <Text style={styles.pageTitle}>
            {t("schedule.mySessions", { defaultValue: "My Sessions" })}
          </Text>
          <Text style={styles.pageSub}>
            {t("schedule.sessionsSub", {
              defaultValue: "Upcoming lessons, history, and live joins in one place.",
            })}
          </Text>
        </View>
        <UpcomingSessionsScreen />
      </View>
    </TabScreenShell>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      flex: { flex: 1 },
      center: { flex: 1, alignItems: "center", justifyContent: "center" },
      pageHero: {
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
        gap: 4,
      },
      pageTitle: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: "800",
        color: c.brandNavy ?? c.text,
      },
      pageSub: { ...typography.bodySm, color: c.textMuted, lineHeight: 20 },

      header: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        backgroundColor: c.surfaceElevated,
        marginHorizontal: space.md,
        marginTop: space.sm,
        marginBottom: space.sm,
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        borderRadius: radii.xl,
        borderWidth: 1,
        borderColor: c.border,
      },
      headerTitle: {
        ...typography.titleSm,
        color: c.brandNavy,
        fontSize: 18,
        fontWeight: "800",
      },

      listContent: { padding: space.md },
      listEmptyGrow: { flexGrow: 1, padding: space.md },
      skeletonSection: { paddingHorizontal: space.md, paddingTop: space.md },

      sectionTitle: {
        ...typography.subtitle,
        color: c.brandNavy ?? c.text,
        marginBottom: 8,
        marginTop: 4,
        fontWeight: "700",
      },
      slotCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.md,
        marginBottom: space.sm,
        borderWidth: 1,
        borderColor: c.border,
      },
      slotTime: { flex: 1, ...typography.subtitle, color: c.textSecondary, fontWeight: "600" },

      calendarSection: { gap: space.md, marginBottom: space.sm },
      weeklyHeading: {
        ...typography.subtitle,
        color: c.brandNavy ?? c.text,
        marginTop: space.xs,
        fontWeight: "700",
      },

      segmentBody: { flex: 1 },
    })
  );
}
