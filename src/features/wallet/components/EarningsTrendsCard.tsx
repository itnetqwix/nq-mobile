import { useQuery } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import React, { useMemo, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useNavigation } from "@react-navigation/native";
import { apiClient } from "../../../api/client";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { notify } from "../../../lib/ui/notify";
import { queryKeys } from "../../../lib/queryKeys";
import { durations, radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import { Button, Chip, HelpBubble, SegmentedControl, StaggerIn } from "../../../components/ui";
import { useCurrencyFormatter } from "../../../lib/intl";
import { Icon } from "@/components/ui";
import {
  buildTrainerEarningsCsvUrl,
  fetchTrainerEarningsSeries,
} from "../walletApi";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";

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
  const [range, setRange] = useState<Range>("weekly");
  const [downloading, setDownloading] = useState(false);

  const storageQ = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
  });
  const analyticsLevel = String(
    (storageQ.data?.entitlements as { analyticsLevel?: string } | undefined)
      ?.analyticsLevel || "basic"
  );
  const levelRank = analyticsRank(analyticsLevel);
  const canTrends = levelRank >= 1;
  const canCsv = levelRank >= 2;
  const canMonthly = levelRank >= 1;

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.wallet.trainerEarningsSeries(range),
    queryFn: () => fetchTrainerEarningsSeries(range),
    staleTime: 5 * 60_000,
    enabled: canTrends,
  });

  const series = data?.series ?? [];
  const maxTotal = useMemo(
    () => Math.max(1, ...series.map((s) => s.total)),
    [series]
  );

  const handleExport = async () => {
    if (!canCsv) {
      notify.info("CSV export is included with Pro and Max locker plans.");
      return;
    }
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
      if (!downloaded?.uri) {
        throw new Error("CSV download failed");
      }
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
      notify.error(err instanceof Error ? err.message : "Could not export earnings.");
    } finally {
      setDownloading(false);
    }
  };

  if (!canTrends) {
    return (
      <View style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
        <Text style={[styles.title, { color: c.textHeading }]}>{t("earningsTrends.title")}</Text>
        <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 8 }]}>
          {canPurchaseLockerPlans()
            ? "Earnings trends unlock on Plus locker and above."
            : "Earnings trends aren't available on your current plan."}
        </Text>
        {canPurchaseLockerPlans() ? (
          <View style={{ marginTop: space.md }}>
            <Button
              size="sm"
              variant="secondary"
              fullWidth={false}
              label="View locker plans"
              onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
            />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <StaggerIn index={0} style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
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
          disabled={downloading || isLoading || !canCsv}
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

      <View style={styles.chartArea}>
        {series.map((point, index) => (
          <TrendBar
            key={point.key}
            index={index}
            heightPct={(point.total / maxTotal) * 100}
            amountLabel={`$${formatCompact(point.total)}`}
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
          {fmt(data?.total ?? 0, { currency: data?.currency })}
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

function formatCompact(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return value.toFixed(0);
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
