import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText, StaggerIn } from "../../../../components/ui";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../../theme";
import type { StoragePlanInfo } from "../../../home/api/homeApi";
import type { StorageCheckoutInterval } from "../../hooks/useStorageCheckoutFlow";

type Props = {
  plans: StoragePlanInfo["plans"];
  currentPlanId: string | undefined;
  interval: StorageCheckoutInterval;
};

const HEADERS = ["Plan", "Storage", "Recording", "Price"];

/** Side-by-side plan summary; the current plan row is tinted. */
export function PlanComparisonTable({ plans, currentPlanId, interval }: Props) {
  const c = useThemeColors();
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
                {p.label}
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
});
