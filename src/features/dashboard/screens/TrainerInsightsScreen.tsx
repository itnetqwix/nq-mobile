import React, { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, EmptyState, Header, ScreenContainer, Skeleton } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { notify } from "../../../lib/ui/notify";
import { queryKeys } from "../../../lib/queryKeys";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import type { HomeStackParamList } from "../../../navigation/types";
import { radii, space, useThemeColors } from "../../../theme";
import { sendTraineeNudge } from "../api/trainerNotesApi";
import { RangeBar } from "../insights/RangeBar";
import { InsightsBody, type InsightsTarget } from "../insights/InsightsBody";
import { ALL_RANGES, fetchTrainerInsights, planFor } from "../lib/trainerInsights";

type Nav = NativeStackNavigationProp<HomeStackParamList>;

const RANGE_SHORT_KEY: Record<number, string> = { 7: "d7", 30: "d30", 90: "d90", 180: "d180", 365: "d365" };
const RANGE_SHORT_DEFAULT: Record<number, string> = { 7: "7D", 30: "30D", 90: "90D", 180: "6M", 365: "1Y" };

/** Trainer Insights: money, what to do next, and how you are doing. */
export function TrainerInsightsScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [days, setDays] = useState(30);
  const [lockedHint, setLockedHint] = useState<number | null>(null);
  const [nudged, setNudged] = useState<ReadonlySet<string>>(new Set());
  const canBuy = canPurchaseLockerPlans();

  const q = useQuery({
    queryKey: [...queryKeys.trainer.insights, days],
    queryFn: () => fetchTrainerInsights(days),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const d = q.data;

  const rangeLabel = (n: number) =>
    n === 365
      ? t("trainerInsights.range.year", { defaultValue: "12 months" })
      : t("trainerInsights.range.days", { defaultValue: "{{n}} days", n });

  const open = (target: InsightsTarget) => {
    haptics.tap();
    switch (target) {
      case "requests":
      case "sessions":
        return openHomeStackScreen(navigation, "DashboardFeature", { featureId: "upcoming-sessions" });
      case "students":
        return openHomeStackScreen(navigation, "DashboardFeature", { featureId: "students" });
      case "payouts":
      case "earnings":
        return openShellSurface(navigation, { surfaceId: "wallet" });
      case "schedule":
        return openShellSurface(navigation, { surfaceId: "trainerSchedule" });
      case "reviews":
        return openShellSurface(navigation, { surfaceId: "trainerReviews" });
      case "profile":
      case "packages":
        return openShellSurface(navigation, { surfaceId: "professionalProfile" });
      case "plans":
        // iOS: no plan purchase in-app (Guideline 3.1.1); callers hide the button there.
        return canBuy ? openHomeStackScreen(navigation, "StoragePlan") : undefined;
    }
  };

  const nudge = async (traineeId: string) => {
    haptics.tap();
    setNudged((s) => new Set(s).add(traineeId));
    try {
      const res = await sendTraineeNudge({ traineeId });
      if (res.message && !res.sent) notify.info(res.message);
    } catch (err: any) {
      setNudged((s) => new Set([...s].filter((id) => id !== traineeId)));
      notify.info(
        err?.response?.data?.error ??
          t("trainerInsights.v2.nudgeFailed", { defaultValue: "Couldn't send. Try again." })
      );
    }
  };

  return (
    <ScreenContainer scroll={false} padding={0}>
      <Header title={t("trainerInsights.screenTitle", { defaultValue: "Insights" })} onBack={() => navigation.goBack()} />
      {!d ? (
        q.isError || q.isSuccess ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t("trainerInsights.errorTitle", { defaultValue: "Couldn't load your insights" })}
            description={t("trainerInsights.errorBody", { defaultValue: "Check your connection and try again." })}
            actionLabel={t("common.retry", { defaultValue: "Retry" })}
            onAction={() => void q.refetch()}
          />
        ) : (
          <View style={styles.content}>
            <Skeleton height={44} radius={radii.pill} />
            <Skeleton height={200} radius={radii.xl} />
            <Skeleton height={180} radius={radii.lg} />
            <Skeleton height={180} radius={radii.lg} />
          </View>
        )
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          stickyHeaderIndices={[0]}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching && !q.isPlaceholderData} onRefresh={() => void q.refetch()} tintColor={c.brand} />
          }
        >
          <View style={[styles.sticky, { backgroundColor: c.surface }]}>
            <RangeBar
              value={days}
              options={ALL_RANGES.map((n) => ({
                key: n,
                label: t(`trainerInsights.rangeShort.${RANGE_SHORT_KEY[n]}`, { defaultValue: RANGE_SHORT_DEFAULT[n] }),
                locked: !d.plan.ranges.includes(n),
              }))}
              onChange={(n) => {
                haptics.select();
                if (!d.plan.ranges.includes(n)) return setLockedHint(n);
                setLockedHint(null);
                setDays(n);
              }}
            />
          </View>

          {q.isError ? (
            <Banner
              tone="warning"
              title={t("trainerInsights.refreshFailedTitle", { defaultValue: "Couldn't refresh: showing your last numbers" })}
              action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void q.refetch() }}
            />
          ) : null}

          {lockedHint ? (
            <Banner
              tone="info"
              title={t("trainerInsights.rangeLockedTitle", {
                defaultValue: "{{range}} of history is part of {{plan}}",
                range: rangeLabel(lockedHint),
                plan: planFor(lockedHint),
              })}
              onDismiss={() => setLockedHint(null)}
              action={
                canBuy
                  ? { label: t("trainerInsights.actions.plans", { defaultValue: "See plans" }), onPress: () => open("plans") }
                  : undefined
              }
            />
          ) : null}

          <View style={q.isPlaceholderData && { opacity: 0.6 }}>
            <InsightsBody
              data={d}
              rangeLabel={rangeLabel(d.days)}
              canBuy={canBuy}
              nudged={nudged}
              onOpen={open}
              onNudge={(id) => void nudge(id)}
            />
          </View>
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingBottom: space.xl, gap: space.smd },
  sticky: { paddingVertical: space.sm },
});
