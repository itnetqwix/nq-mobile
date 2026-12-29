import React, { useEffect, useState } from "react";
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, EmptyState, Header, ScreenContainer, Skeleton } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { notify } from "../../../lib/ui/notify";
import { queryKeys } from "../../../lib/queryKeys";
import { canHandOffPlanToWeb, canMentionPlanUpgrade, canPurchaseLockerPlans } from "../../../config/storePolicy";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import type { HomeStackParamList } from "../../../navigation/types";
import { radii, space, useThemeColors } from "../../../theme";
import { useAuthStore } from "../../auth/context/AuthContext";
import { PlanWebAction } from "../../plans/components/PlanWebAction";
import { fetchStorageInfo, type StoragePlanInfo } from "../../home/api/homeApi";
import { useRefreshOnFocusAndForeground } from "../../../lib/useRefreshOnFocusAndForeground";
import { sendTraineeNudge } from "../api/trainerNotesApi";
import { RangeBar } from "../insights/RangeBar";
import { InsightsBody, type InsightsTarget } from "../insights/InsightsBody";
import { ALL_RANGES, fetchTrainerInsights } from "../lib/trainerInsights";
import {
  clampRange,
  insightsErrorKind,
  isFinalPlanError,
  isWrongAccountType,
  planTargetForRange,
  shownTarget,
  shownRange,
  upgradeAvailable,
  upgradeCta,
} from "../lib/insightsPlan";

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
  const canHandOff = canHandOffPlanToWeb(Platform.OS);
  const canMentionPlan = canMentionPlanUpgrade(Platform.OS);
  const queryClient = useQueryClient();
  const { accountType } = useAuthStore();
  const wrongAccount = isWrongAccountType(accountType);

  const q = useQuery({
    queryKey: [...queryKeys.trainer.insights, days],
    queryFn: () => fetchTrainerInsights(days),
    enabled: !wrongAccount,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    // The cache is persisted and the app default skips refetch on mount: ask for fresh numbers when stale.
    refetchOnMount: true,
    // A plan gate or a wrong account will not change by asking again.
    retry: (count, err) => !isFinalPlanError(err) && count < 1,
  });
  const d = q.data;
  // Catalog labels for "which plan unlocks this range". Unknown until loaded (or on an older server).
  const storageQ = useQuery({ queryKey: queryKeys.storage.info, queryFn: fetchStorageInfo, staleTime: 60_000, enabled: !wrongAccount });
  const catalog = storageQ.data?.plans;
  const errorKind = q.error ? insightsErrorKind(q.error) : null;

  // The plan can change outside the app (web checkout, another device): look again on focus and foreground.
  useRefreshOnFocusAndForeground(() => {
    if (wrongAccount) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.storage.info });
    if (!q.isFetching) void q.refetch();
  });

  // After a downgrade or expiry the remembered range can be longer than the plan allows. The server
  // clamps `days`; follow it so the highlight matches the data and the next fetch asks for a valid range.
  useEffect(() => {
    if (!d || q.isPlaceholderData) return;
    const next = clampRange(d.days, d.plan.ranges);
    if (next === days) return;
    if (next === d.days) queryClient.setQueryData([...queryKeys.trainer.insights, next], d);
    setDays(next);
  }, [d, q.isPlaceholderData, days, queryClient]);

  // A range that was locked a moment ago may be open now (plan bought elsewhere).
  useEffect(() => {
    if (lockedHint && d?.plan.ranges.includes(lockedHint)) setLockedHint(null);
  }, [d, lockedHint]);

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
        wrongAccount || errorKind === "wrong_account" ? (
          <EmptyState
            icon="person-outline"
            title={t("trainerInsights.v2.wrongAccountTitle", { defaultValue: "Insights are for expert accounts" })}
            description={t("trainerInsights.v2.wrongAccountBody", {
              defaultValue: "Switch to your expert account to see profile views, bookings and earnings.",
            })}
          />
        ) : errorKind === "plan_lookup" ? (
          // Not the same as Free: the server could not tell which plan this is, so show no locks and no upsell.
          <EmptyState
            icon="refresh-outline"
            title={t("trainerInsights.v2.planCheckFailedTitle", { defaultValue: "We couldn't check your plan right now" })}
            description={t("trainerInsights.v2.planCheckFailedBody", { defaultValue: "Your numbers are safe. Try again in a moment." })}
            actionLabel={t("common.retry", { defaultValue: "Retry" })}
            onAction={() => void q.refetch()}
          />
        ) : q.isError || q.isSuccess ? (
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
              value={shownRange(d, days)}
              options={ALL_RANGES.map((n) => {
                const locked = !d.plan.ranges.includes(n);
                const label = t(`trainerInsights.rangeShort.${RANGE_SHORT_KEY[n]}`, { defaultValue: RANGE_SHORT_DEFAULT[n] }) as string;
                const target = shownTarget(planTargetForRange(n, catalog), canMentionPlan);
                const state = !locked
                  ? null
                  : target.state === "plan"
                    ? (t("trainerInsights.v2.includedIn", { defaultValue: "Included in {{plan}}", plan: target.label }) as string)
                    : target.state === "none"
                      ? (t("trainerInsights.v2.notOnPlan", { defaultValue: "Not available on your plan" }) as string)
                      : null;
                return { key: n, label, locked, a11yLabel: state ? `${label}, ${state}` : label };
              })}
              onChange={(n) => {
                haptics.select();
                // Locked: explain, and leave the current range (and its data) exactly as it is.
                if (!d.plan.ranges.includes(n)) return setLockedHint(n);
                setLockedHint(null);
                setDays(n);
              }}
            />
          </View>

          {q.isError ? (
            <Banner
              tone="warning"
              title={
                errorKind === "plan_lookup"
                  ? (t("trainerInsights.v2.refreshPlanFailedTitle", {
                      defaultValue: "Couldn't check your plan: showing your last numbers",
                    }) as string)
                  : (t("trainerInsights.refreshFailedTitle", { defaultValue: "Couldn't refresh: showing your last numbers" }) as string)
              }
              action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void q.refetch() }}
            />
          ) : null}

          {lockedHint ? (
            <LockedRangeBanner
              range={lockedHint}
              rangeLabel={rangeLabel(lockedHint)}
              catalog={catalog}
              canBuy={canBuy}
              canHandOff={canHandOff}
              canMentionPlan={canMentionPlan}
              hasNextPlan={upgradeAvailable(d.plan.nextPlan, true)}
              onDismiss={() => setLockedHint(null)}
              onSeePlans={() => open("plans")}
            />
          ) : null}

          <View style={q.isPlaceholderData && { opacity: 0.6 }}>
            <InsightsBody
              data={d}
              rangeLabel={rangeLabel(d.days)}
              canBuy={canBuy}
              canHandOff={canHandOff}
              canMentionPlan={canMentionPlan}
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

/** Why a range is locked: names the plan from the catalog, or says it is not on this plan. No button without a plan to buy. */
function LockedRangeBanner({
  range,
  rangeLabel,
  catalog,
  canBuy,
  canHandOff,
  canMentionPlan,
  hasNextPlan,
  onDismiss,
  onSeePlans,
}: {
  range: number;
  rangeLabel: string;
  catalog: StoragePlanInfo["plans"] | undefined;
  canBuy: boolean;
  canHandOff: boolean;
  canMentionPlan: boolean;
  hasNextPlan: boolean;
  onDismiss: () => void;
  onSeePlans: () => void;
}) {
  const { t } = useAppTranslation();
  const target = shownTarget(planTargetForRange(range, catalog), canMentionPlan);
  const title =
    target.state === "plan"
      ? (t("trainerInsights.v2.rangeLocked", { defaultValue: "{{range}} of history is part of {{plan}}", range: rangeLabel, plan: target.label }) as string)
      : target.state === "none"
        ? (t("trainerInsights.v2.rangeLockedNone", { defaultValue: "{{range}} of history isn't available on your plan", range: rangeLabel }) as string)
        : (t("trainerInsights.v2.rangeLockedGeneric", { defaultValue: "{{range}} of history needs a bigger plan", range: rangeLabel }) as string);
  const cta = upgradeCta({ canBuy, canHandOff }, target.state !== "none" && hasNextPlan);
  return (
    <Banner
      tone="info"
      title={title}
      onDismiss={onDismiss}
      action={
        cta === "button"
          ? { label: t("trainerInsights.actions.plans", { defaultValue: "See plans" }) as string, onPress: onSeePlans }
          : undefined
      }
    >
      {cta === "web" ? <PlanWebAction target="plans" /> : null}
    </Banner>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingBottom: space.xl, gap: space.smd },
  sticky: { paddingVertical: space.sm },
});
