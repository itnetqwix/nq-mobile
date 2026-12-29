import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useNavigation } from "@react-navigation/native";
import { apiClient } from "../../../api/client";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { notify } from "../../../lib/ui/notify";
import { queryKeys } from "../../../lib/queryKeys";
import { durations, radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import { Button, Chip, HelpBubble, SegmentedControl, Skeleton, StaggerIn } from "../../../components/ui";
import { useCurrencyFormatter } from "../../../lib/intl";
import { Icon } from "@/components/ui";
import {
  buildTrainerEarningsCsvUrl,
  fetchTrainerEarningsSeries,
} from "../walletApi";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { PlanWebAction } from "../../plans/components/PlanWebAction";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { canHandOffPlanToWeb, canMentionPlanUpgrade, canPurchaseLockerPlans } from "../../../config/storePolicy";
import { useRefreshOnFocusAndForeground } from "../../../lib/useRefreshOnFocusAndForeground";
import {
  csvHasRows,
  isFinalPlanError,
  isPlanLookupFailed,
  planRequiredInfo,
  planTargetForFeature,
  shownTarget,
  upgradeCta,
} from "../../dashboard/lib/insightsPlan";
import { finiteOr0 } from "../../dashboard/lib/trainerInsights";

type Range = "weekly" | "monthly";

function analyticsRank(level: string | undefined): number {
  switch (String(level || "basic")) {
    case "full":
      return 3;
    case "advanced":
      return 2;
    case "standard":
      return 1;
    default:
      return 0;
  }
}

/**
 * Trainer-side earnings trends with a lightweight bar chart and a CSV
 * export button. We render bars with pure `<View />` blocks instead of
 * pulling in a chart library — keeps the bundle lean and the visuals
 * consistent with the rest of the app.
 */
export function EarningsTrendsCard() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const fmt = useCurrencyFormatter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<Range>("weekly");
  const [downloading, setDownloading] = useState(false);
  const canBuy = canPurchaseLockerPlans();
  const canMentionPlan = canMentionPlanUpgrade(Platform.OS);
  /** `planRequiredInfo` without the plan name on iOS store builds: no text here may point to a bigger plan. */
  const planGateOf = (error: unknown) => {
    const gate = planRequiredInfo(error);
    return gate && !canMentionPlan ? { requiredPlan: null } : gate;
  };

  const storageQ = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
  });
  const plans = storageQ.data?.plans;
  const analyticsLevel = String(
    (storageQ.data?.entitlements as { analyticsLevel?: string } | undefined)
      ?.analyticsLevel || "basic"
  );
  const levelRank = analyticsRank(analyticsLevel);
  // Per-plan flags from the server win; older servers only send the level.
  const planFeatures = plans?.find((p) => p.id === storageQ.data?.planId)?.analytics?.features;
  const canTrends = planFeatures?.earningsSeries ?? levelRank >= 1;
  const canCsv = planFeatures?.csv ?? levelRank >= 2;
  const canMonthly = canTrends;
  // No storage answer at all: we do not know the plan, so say nothing about locks (not "Free").
  const planUnknown = !storageQ.data && storageQ.isError;
  const planPending = !storageQ.data && !storageQ.isError;

  const { data, isLoading, error: seriesError, refetch: refetchSeries } = useQuery({
    queryKey: queryKeys.wallet.trainerEarningsSeries(range),
    queryFn: () => fetchTrainerEarningsSeries(range),
    staleTime: 5 * 60_000,
    enabled: canTrends,
    // A plan gate will not clear on retry.
    retry: (count, err) => !isFinalPlanError(err) && count < 2,
  });

  const planGate = planGateOf(seriesError);
  const lookupFailed = isPlanLookupFailed(seriesError);
  const planCopyKey = planGate?.requiredPlan
    ? { key: "earningsTrends.planRequired", def: "Earnings charts need the {{plan}} locker plan." }
    : { key: "earningsTrends.planRequiredNone", def: "Earnings charts aren't available on your plan." };
  useEffect(() => {
    if (!planGate) return;
    notify.info(
      t(planCopyKey.key, { defaultValue: planCopyKey.def, plan: planGate.requiredPlan ?? "" }) as string
    );
    // The entitlement the card trusted is out of date (plan changed elsewhere): refresh it, and
    // go back to the weekly chart instead of leaving a broken one.
    void queryClient.invalidateQueries({ queryKey: queryKeys.storage.info });
    if (range === "monthly") setRange("weekly");
    // Toast once per gate, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesError]);

  // The plan can change outside the app: look again on focus and foreground (also retries a failed read).
  useRefreshOnFocusAndForeground(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.storage.info });
    if (seriesError && !planGate) void refetchSeries();
  });

  const series = useMemo(
    () => (data?.series ?? []).map((s) => ({ ...s, total: finiteOr0(s.total) })),
    [data]
  );
  const maxTotal = useMemo(
    () => Math.max(1, ...series.map((s) => s.total)),
    [series]
  );
  const hasEarnings = series.some((s) => s.total > 0);

  /** Chart label: whole amounts, thousands as "1.2k", symbol from the currency formatter. */
  const compactMoney = (v: number) =>
    v >= 1000
      ? `${fmt(v / 1000, { currency: data?.currency, minimumFractionDigits: 0, maximumFractionDigits: 1 })}k`
      : fmt(v, { currency: data?.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });

  const planGateToast = (info: { requiredPlan: string | null }) =>
    notify.info(
      info.requiredPlan
        ? (t("earningsTrends.planRequired", { defaultValue: "Earnings charts need the {{plan}} locker plan.", plan: info.requiredPlan }) as string)
        : (t("earningsTrends.planRequiredNone", { defaultValue: "Earnings charts aren't available on your plan." }) as string)
    );

  const handleExport = async () => {
    if (!canCsv) {
      const target = shownTarget(planTargetForFeature("csv", plans), canMentionPlan);
      notify.info(
        target.state === "plan"
          ? (t("earningsTrends.csvLockedOn", { defaultValue: "CSV export is included with {{plan}} and above.", plan: target.label }) as string)
          : target.state === "none"
            ? (t("earningsTrends.csvLockedNone", { defaultValue: "CSV export isn't available on your plan." }) as string)
            : (t("earningsTrends.csvLockedGeneric", { defaultValue: "CSV export needs a bigger plan." }) as string)
      );
      return;
    }
    const emptyToast = () =>
      notify.info(
        t("earningsTrends.csvEmpty", {
          defaultValue: "Nothing to export yet. Your earnings will appear here after your first paid lesson.",
        }) as string
      );
    // Known to be empty already: skip the download.
    if (data && !hasEarnings) return emptyToast();
    try {
      setDownloading(true);
      const csvPath = buildTrainerEarningsCsvUrl(range);
      const fileUri = `${FileSystem.cacheDirectory}netqwix-earnings-${range}-${Date.now()}.csv`;
      const baseURL = (apiClient.defaults?.baseURL as string | undefined) ?? "";
      const csvUrl = `${baseURL}${csvPath}`;
      const auth = (apiClient.defaults?.headers as any)?.common?.Authorization ?? "";
      const downloaded = await FileSystem.downloadAsync(csvUrl, fileUri, {
        headers: auth ? { Authorization: String(auth) } : undefined,
      });
      const status = downloaded?.status ?? 200;
      // `downloadAsync` does not throw on HTTP errors: the server's JSON body was saved to the file.
      const readBody = async () => {
        try {
          return await FileSystem.readAsStringAsync(downloaded.uri);
        } catch {
          return null;
        }
      };
      if (status >= 400) {
        const body = await readBody();
        if (isPlanLookupFailed(body)) {
          notify.info(
            t("earningsTrends.planCheckFailedToast", { defaultValue: "We couldn't check your plan right now. Try again in a moment." }) as string
          );
          return;
        }
        const gate = planGateOf(body);
        if (gate) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.storage.info });
          planGateToast(gate);
          return;
        }
        throw new Error(t("earningsTrends.exportFailed", { defaultValue: "Could not export earnings." }) as string);
      }
      if (!downloaded?.uri) {
        throw new Error(t("earningsTrends.exportFailed", { defaultValue: "Could not export earnings." }) as string);
      }
      // A header-only file has nothing worth sharing.
      const text = await readBody();
      if (text !== null && !csvHasRows(text)) return emptyToast();
      try {
        await Share.share(
          Platform.OS === "ios"
            ? { url: downloaded.uri, title: t("earningsTrends.exportTitle") }
            : { message: downloaded.uri, title: t("earningsTrends.exportTitle") }
        );
      } catch {
        notify.success(t("earningsTrends.exportSavedTo", { uri: downloaded.uri }));
      }
    } catch (err) {
      const gate = planGateOf(err);
      if (gate) {
        planGateToast(gate);
      } else if (isPlanLookupFailed(err)) {
        notify.info(
          t("earningsTrends.planCheckFailedToast", { defaultValue: "We couldn't check your plan right now. Try again in a moment." }) as string
        );
      } else {
        notify.error(
          err instanceof Error ? err.message : (t("earningsTrends.exportFailed", { defaultValue: "Could not export earnings." }) as string)
        );
      }
    } finally {
      setDownloading(false);
    }
  };

  const retryAll = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.storage.info });
    if (canTrends) void refetchSeries();
  };

  const cardStyle = [styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }];

  if (planPending) {
    return (
      <View style={cardStyle}>
        <Text style={[styles.title, { color: c.textHeading }]}>{t("earningsTrends.title")}</Text>
        <Skeleton height={120} radius={radii.lg} />
      </View>
    );
  }

  // The server could not tell which plan this is. That is not Free: no lock, no upsell, just try again.
  if (planUnknown || lookupFailed || (!!seriesError && !planGate)) {
    return (
      <View style={cardStyle}>
        <Text style={[styles.title, { color: c.textHeading }]}>{t("earningsTrends.title")}</Text>
        <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 8 }]}>
          {planUnknown || lookupFailed
            ? t("earningsTrends.planCheckFailedTitle", { defaultValue: "We couldn't check your plan right now" })
            : t("earningsTrends.loadFailed", { defaultValue: "Couldn't load your earnings trends." })}
        </Text>
        <Text style={[typography.caption, { color: c.textMuted }]}>
          {t("earningsTrends.planCheckFailedBody", { defaultValue: "Try again in a moment." })}
        </Text>
        <View style={{ marginTop: space.md }}>
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            label={t("earningsTrends.retry", { defaultValue: "Try again" }) as string}
            onPress={retryAll}
          />
        </View>
      </View>
    );
  }

  const gatedWeekly = !!planGate && range === "weekly";
  if (!canTrends || gatedWeekly) {
    const target = shownTarget(planTargetForFeature("earningsSeries", plans), canMentionPlan);
    // A 403 body names the plan too, and `null` there means no plan unlocks it.
    const planName = target.state === "plan" ? target.label : planGate?.requiredPlan ?? null;
    const noPlan = target.state === "none" || (!!planGate && planGate.requiredPlan === null);
    const cta = upgradeCta({ canBuy, canHandOff: canHandOffPlanToWeb(Platform.OS) }, !noPlan);
    return (
      <View style={cardStyle}>
        <Text style={[styles.title, { color: c.textHeading }]}>{t("earningsTrends.title")}</Text>
        <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 8 }]}>
          {noPlan
            ? t("earningsTrends.lockedNone", { defaultValue: "Earnings trends aren't available on your plan." })
            : planName
              ? t("earningsTrends.lockedOn", { defaultValue: "Earnings trends unlock on {{plan}} and above.", plan: planName })
              : t("earningsTrends.lockedGeneric", { defaultValue: "Earnings trends need a bigger plan." })}
        </Text>
        {cta === "web" ? <PlanWebAction target="plans" /> : null}
        {cta === "button" ? (
          <View style={{ marginTop: space.md }}>
            <Button
              size="sm"
              variant="secondary"
              fullWidth={false}
              label={t("earningsTrends.viewPlans", { defaultValue: "View locker plans" }) as string}
              accessibilityRole="button"
              accessibilityLabel={
                planName
                  ? (t("trainerInsights.v2.upgradeTo", { defaultValue: "Upgrade to {{plan}}", plan: planName }) as string)
                  : undefined
              }
              onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
            />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <StaggerIn index={0} style={cardStyle}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: c.text }]}>
            {t("earningsTrends.title")}
          </Text>
          <HelpBubble
            topic={t("help.commission.topic", { defaultValue: "How commission works" })}
          >
            {t("help.commission.body", {
              defaultValue:
                "NetQwix charges a small platform commission (usually 15%) on each booking. The amounts you see in this card are your earnings after commission and refunds. Payouts move to your bank or Stripe account on the platform schedule.",
            })}
          </HelpBubble>
        </View>
        <Chip
          icon="download-outline"
          label={downloading ? t("earningsTrends.exporting") : t("earningsTrends.export")}
          disabled={downloading || isLoading}
          onPress={handleExport}
        />
      </View>

      <SegmentedControl<Range>
        compact
        options={[
          { key: "weekly", label: t("earningsTrends.segWeekly") },
          ...(canMonthly ? [{ key: "monthly" as const, label: t("earningsTrends.segMonthly") }] : []),
        ]}
        value={range}
        onChange={setRange}
      />

      {data && !hasEarnings ? (
        <Text style={[typography.bodySm, { color: c.textMuted }]}>
          {t("earningsTrends.noData", { defaultValue: "No earnings in this period yet." })}
        </Text>
      ) : null}

      <View style={styles.chartArea}>
        {series.map((point, index) => (
          <TrendBar
            key={point.key}
            index={index}
            heightPct={(point.total / maxTotal) * 100}
            amountLabel={compactMoney(point.total)}
            label={point.label}
            active={point.total > 0}
            isPeak={point.total === maxTotal && point.total > 0}
            showAmount={series.length <= 8 || (point.total === maxTotal && point.total > 0)}
          />
        ))}
      </View>

      <View style={styles.totalRow}>
        <Text style={[styles.totalLabel, { color: c.textMuted }]}>
          {t("earningsTrends.total")}
        </Text>
        <Text style={[styles.totalValue, { color: c.text }]}>
          {fmt(finiteOr0(data?.total), { currency: data?.currency })}
        </Text>
      </View>
    </StaggerIn>
  );
}

/** One bar: grows up from zero on mount, staggered by position; the peak is highlighted. */
function TrendBar({
  index,
  heightPct,
  amountLabel,
  label,
  active,
  isPeak,
  showAmount,
}: {
  index: number;
  heightPct: number;
  amountLabel: string;
  label: string;
  active: boolean;
  isPeak: boolean;
  showAmount: boolean;
}) {
  const c = useThemeColors();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const grow = useSharedValue(reduceMotion ? 1 : 0);
  React.useEffect(() => {
    if (reduceMotion) {
      grow.value = 1;
      return;
    }
    grow.value = withDelay(
      Math.min(index, 10) * 40,
      withTiming(1, { duration: durations.slow * 2, easing: Easing.out(Easing.cubic) })
    );
  }, [grow, index, reduceMotion]);
  const fillStyle = useAnimatedStyle(() => ({
    height: `${Math.max(2, heightPct) * grow.value}%`,
  }));
  return (
    <View style={styles.chartCol}>
      <Text
        style={[styles.barAmount, { color: isPeak ? c.textHeading : c.textMuted, opacity: showAmount ? 1 : 0 }]}
        numberOfLines={1}
      >
        {amountLabel}
      </Text>
      <View style={[styles.barTrack, { backgroundColor: c.surfaceMuted }]}>
        <Animated.View
          style={[
            styles.barFill,
            { backgroundColor: !active ? c.borderSubtle : isPeak ? c.brandNavy : c.brandAccent },
            fillStyle,
          ]}
        />
      </View>
      <Text style={[styles.barLabel, { color: c.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      card: {
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        padding: space.md,
        gap: space.sm,
      },
      headerRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      },
      titleRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
      title: { ...typography.titleSm, flexShrink: 1 },
      exportBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      exportText: { ...typography.captionStrong },
      segments: { flexDirection: "row", gap: 6 },
      segment: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      segmentText: { ...typography.captionStrong },
      chartArea: {
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 6,
        height: 160,
        marginTop: 4,
      },
      chartCol: {
        flex: 1,
        alignItems: "center",
        gap: 4,
        justifyContent: "flex-end",
      },
      barTrack: {
        width: "100%",
        flex: 1,
        borderRadius: radii.sm,
        justifyContent: "flex-end",
        overflow: "hidden",
      },
      barFill: {
        width: "100%",
        borderTopLeftRadius: 4,
        borderTopRightRadius: 4,
      },
      barAmount: { ...typography.micro },
      barLabel: { ...typography.nano },
      totalRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: 4,
      },
      totalLabel: {
        ...typography.micro,
        textTransform: "uppercase",
        letterSpacing: 0.6,
      },
      totalValue: { ...typography.amountMd },
    })
  );
}
