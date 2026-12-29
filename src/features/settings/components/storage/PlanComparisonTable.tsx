import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, StaggerIn } from "../../../../components/ui";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../../theme";
import type { StoragePlanInfo } from "../../../home/api/homeApi";
import type { StorageCheckoutInterval } from "../../hooks/useStorageCheckoutFlow";
import { FEATURE_ROWS, hasAnalyticsMatrix, planColumnLabel } from "./planAnalyticsRows";

type Props = {
  plans: StoragePlanInfo["plans"];
  currentPlanId: string | undefined;
  interval: StorageCheckoutInterval;
  /** Trainer accounts also see what each plan unlocks in Insights and earnings. */
  isTrainer?: boolean;
};

type Plan = StoragePlanInfo["plans"][number];

const HEADERS = ["Plan", "Storage", "Recording", "Price"];

/** Side-by-side plan summary; the current plan row is tinted. */
export function PlanComparisonTable({ plans, currentPlanId, interval, isTrainer }: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  // Older servers send no `analytics`; then there is nothing to compare.
  const showAnalytics = hasAnalyticsMatrix(plans, isTrainer);
  const days = (n: number) => t("plans.compare.days", { defaultValue: "{{count}} days", count: n }) as string;
  return (
    <StaggerIn index={2}>
      <View style={[styles.table, { borderColor: c.border }]}>
        <View style={[styles.head, { backgroundColor: c.surfaceMuted }]}>
          {HEADERS.map((h) => (
            <AppText key={h} variant="micro" tone="muted" style={styles.cell}>
              {h}
            </AppText>
          ))}
        </View>
        {plans.map((p) => {
          const amount = interval === "yearly" ? p.yearlyPrice : p.monthlyPrice;
          const price =
            amount <= 0 ? "Free" : `$${amount.toFixed(2)}${interval === "yearly" ? "/yr" : "/mo"}`;
          const rec =
            p.recordingEnabled && p.recordingQualityLabel
              ? p.recordingQualityLabel
              : p.recordingEnabled
                ? "Yes"
                : "—";
          const isCurrent = currentPlanId === p.id;
          return (
            <View
              key={p.id}
              style={[
                styles.row,
                { borderTopColor: c.border },
                isCurrent && { backgroundColor: c.brandSubtle },
              ]}
            >
              <AppText variant={isCurrent ? "captionStrong" : "caption"} style={styles.cell}>
                {planColumnLabel(p)}
              </AppText>
              <AppText variant="caption" tone="muted" style={styles.cell}>
                {formatStorageGb(p.quotaBytes)}
              </AppText>
              <AppText variant="caption" tone="muted" style={styles.cell}>
                {rec}
              </AppText>
              <AppText variant="caption" tone="muted" style={styles.cell}>
                {price}
              </AppText>
            </View>
          );
        })}
      </View>
      {showAnalytics ? (
        <View style={[styles.table, { borderColor: c.border }]}>
          <AppText variant="captionStrong" style={styles.sectionTitle}>
            {t("plans.compare.analyticsTitle", { defaultValue: "Trainer analytics" })}
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View>
              <View style={[styles.head, { backgroundColor: c.surfaceMuted }]}>
                <View style={styles.labelCol} />
                {plans.map((p) => (
                  <AppText key={p.id} variant="micro" tone="muted" style={styles.planCol}>
                    {planColumnLabel(p)}
                  </AppText>
                ))}
              </View>
              {FEATURE_ROWS.map((row) => (
                <View key={row.id} style={[styles.row, { borderTopColor: c.border }]}>
                  <AppText variant="caption" style={styles.labelCol}>
                    {t(`plans.compare.feature.${row.id}`, { defaultValue: row.label })}
                  </AppText>
                  {plans.map((p) => {
                    const v = row.cell(p, days);
                    const current = currentPlanId === p.id;
                    const rowLabel = t(`plans.compare.feature.${row.id}`, { defaultValue: row.label }) as string;
                    const state =
                      v === true
                        ? (t("plans.compare.included", { defaultValue: "Included" }) as string)
                        : v === false || v === null
                          ? (t("plans.compare.notIncluded", { defaultValue: "Not included" }) as string)
                          : v;
                    return (
                      <AppText
                        key={p.id}
                        variant={current ? "captionStrong" : "caption"}
                        tone={v === true ? undefined : "muted"}
                        style={[styles.planCol, current && { backgroundColor: c.brandSubtle }]}
                        accessibilityLabel={`${planColumnLabel(p)}, ${rowLabel}: ${state}`}
                      >
                        {v === true ? "✓" : v === false || v === null ? "—" : v}
                      </AppText>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  table: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.xl,
    overflow: "hidden",
    marginBottom: space.md,
  },
  head: { flexDirection: "row", paddingVertical: space.sm, paddingHorizontal: space.smd },
  row: {
    flexDirection: "row",
    paddingVertical: space.smd,
    paddingHorizontal: space.smd,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cell: { flex: 1 },
  sectionTitle: { paddingHorizontal: space.smd, paddingVertical: space.sm },
  labelCol: { width: 150 },
  planCol: { width: 76, textAlign: "center" },
});
