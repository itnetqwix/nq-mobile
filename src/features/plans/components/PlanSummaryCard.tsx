import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Icon, PressableScale, Pill, Skeleton, StaggerIn, UsageBar } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { formatStorageGb } from "../../../lib/storageLimits";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { radii, space, useThemeColors } from "../../../theme";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { canMentionPlanUpgrade, canPurchaseLockerPlans } from "../../../config/storePolicy";
import { usePlanSheet } from "../PlanSheetContext";

type Props = { index?: number; /** Tighter spacing for list headers (Locker, Recordings). */ compact?: boolean };

/** Plan badge + usage meter. Tapping upgrades on Free, manages on a paid plan. */
export function PlanSummaryCard({ index = 0, compact }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const navigation = useNavigation();
  const { openPlans } = usePlanSheet();
  const canBuy = canPurchaseLockerPlans();
  const q = useQuery({ queryKey: queryKeys.storage.info, queryFn: fetchStorageInfo, staleTime: 60_000 });

  if (q.isError && !q.data) {
    // Never vanish: a silent card reads as "there is no plan". Offer a retry instead.
    return (
      <StaggerIn index={index} style={{ marginBottom: compact ? space.sm : space.md }}>
        <PressableScale
          accessibilityRole="button"
          onPress={() => void q.refetch()}
          style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}
        >
          <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
            {t("plans.summary.errorTitle", { defaultValue: "Couldn't load your plan" })}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t("plans.summary.errorBody", { defaultValue: "Tap to try again." })}
          </AppText>
        </PressableScale>
      </StaggerIn>
    );
  }
  const info = q.data;
  const isFree = !info || String(info.planId || "free") === "free";
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const left = Math.max(0, quota - used);
  const meterColor = pct >= 90 ? c.danger : pct >= 70 ? c.warning : undefined;
  const actionLabel = isFree ? t("plans.summary.upgrade") : t("plans.summary.manage");

  return (
    <StaggerIn index={index} style={{ marginBottom: compact ? space.sm : space.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("plans.summary.a11y")}
        onPress={() => {
          haptics.tap();
          // Free + purchasable: plan picker. Otherwise (paid, or iOS where plans can't be sold in-app):
          // the Storage screen, which shows usage, the current plan and billing.
          if (isFree && canBuy) openPlans(pct >= 70 ? "storageFull" : "default");
          else openHomeStackScreen(navigation as any, "StoragePlan");
        }}
        style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}
      >
        {q.isLoading || !info ? (
          <Skeleton width="100%" height={56} />
        ) : (
          <>
            <View style={styles.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flex: 1 }}>
                <Pill label={info.planLabel ?? "Free"} tone={isFree ? "neutral" : "info"} />
                <AppText variant="captionStrong" tone="muted">
                  {t("plans.yourLocker")}
                </AppText>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
                <AppText variant="captionStrong" style={{ color: c.brandNavy }}>
                  {canBuy ? actionLabel : t("plans.summary.details", { defaultValue: "Details" })}
                </AppText>
                <Icon name="chevron-forward" size={16} color={c.brandNavy} />
              </View>
            </View>
            <View style={styles.row}>
              <AppText variant="titleSm" style={{ color: c.textHeading }}>
                {formatStorageGb(used)} / {formatStorageGb(quota)}
              </AppText>
              <AppText variant="captionStrong" style={{ color: meterColor ?? c.textMuted }}>
                {pct}%
              </AppText>
            </View>
            <UsageBar pct={Math.max(pct, used > 0 ? 2 : 0)} height={8} color={meterColor} />
            <AppText variant="caption" tone="muted">
              {pct >= 100
                ? canMentionPlanUpgrade(Platform.OS)
                  ? t("plans.summary.full", { defaultValue: "Your locker is full. Free up space or add storage." })
                  : t("plans.summary.fullInfo", { defaultValue: "Your locker is full. Delete items to free up space." })
                : t("plans.summary.left", { defaultValue: "{{size}} free", size: formatStorageGb(left) })}
            </AppText>
            {!canBuy ? (
              <AppText variant="caption" tone="muted">
                {t("plans.summary.manageOnWeb", {
                  defaultValue: "Plan changes aren't available in the app.",
                })}
              </AppText>
            ) : null}
          </>
        )}
      </PressableScale>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.xl, padding: space.md, gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
