import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Icon, PressableScale, Pill, Skeleton, StaggerIn, UsageBar } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { formatStorageGb } from "../../../lib/storageLimits";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { radii, space, useThemeColors } from "../../../theme";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { usePlanSheet } from "../PlanSheetContext";

type Props = { index?: number };

/** Plan badge + usage meter. Tapping upgrades on Free, manages on a paid plan. */
export function PlanSummaryCard({ index = 0 }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const navigation = useNavigation();
  const { openPlans } = usePlanSheet();
  const canBuy = canPurchaseLockerPlans();
  const q = useQuery({ queryKey: queryKeys.storage.info, queryFn: fetchStorageInfo, staleTime: 60_000 });

  if (q.isError && !q.data) return null;
  const info = q.data;
  const isFree = !info || String(info.planId || "free") === "free";
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;

  return (
    <StaggerIn index={index} style={{ marginBottom: space.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("plans.summary.a11y")}
        onPress={() => {
          haptics.tap();
          if (isFree) openPlans("default");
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
                {canBuy ? (
                  <AppText variant="captionStrong" style={{ color: c.brandNavy }}>
                    {isFree ? t("plans.summary.upgrade") : t("plans.summary.manage")}
                  </AppText>
                ) : null}
                <Icon name="chevron-forward" size={16} color={c.brandNavy} />
              </View>
            </View>
            <AppText variant="titleSm" style={{ color: c.textHeading }}>
              {formatStorageGb(used)} / {formatStorageGb(quota)}
            </AppText>
            <UsageBar pct={pct} height={8} color={pct >= 90 ? c.danger : undefined} />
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
