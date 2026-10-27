import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Pill, StaggerIn } from "../../../../components/ui";
import { formatPlanSubtitle, planChangeCta, RECOMMENDED_STORAGE_PLAN_ID } from "../../../../lib/locker/planDisplay";
import { radii, space, useThemeColors } from "../../../../theme";
import type { StoragePlanInfo } from "../../../home/api/homeApi";
import type { StorageCheckoutInterval } from "../../hooks/useStorageCheckoutFlow";

type Props = {
  plan: StoragePlanInfo["plans"][number];
  index: number;
  interval: StorageCheckoutInterval;
  currentPlanId: string | undefined;
  walletEnabled: boolean;
  busy: boolean;
  onDetails: () => void;
  onSelect: (paymentMethod: "card" | "wallet") => void;
};

/** One purchasable plan: name, price, and Details / Upgrade / Wallet actions. */
export function PlanCard({
  plan,
  index,
  interval,
  currentPlanId,
  walletEnabled,
  busy,
  onDetails,
  onSelect,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const price = interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
  const isCurrent = currentPlanId === plan.id;
  const recommended = plan.id === RECOMMENDED_STORAGE_PLAN_ID;
  const cta = planChangeCta(currentPlanId, plan.id);

  return (
    <StaggerIn index={index + 3}>
      <View
        style={[
          styles.card,
          { borderColor: c.border, backgroundColor: c.surfaceElevated },
          recommended && { borderColor: c.brandAccent, borderWidth: 1.5 },
          isCurrent && { borderColor: c.brandNavy, backgroundColor: c.brandSubtle },
        ]}
      >
        <View style={styles.top}>
          <View style={styles.titleCol}>
            <View style={styles.titleRow}>
              <AppText variant="titleSm" style={{ color: c.textHeading }}>
                {plan.label}
              </AppText>
              {recommended ? <Pill label="Recommended" tone="info" /> : null}
            </View>
            <AppText variant="caption" tone="muted">
              {formatPlanSubtitle(plan)}
            </AppText>
          </View>
          <AppText variant="amountMd" style={{ color: c.brandNavy }}>
            ${price.toFixed(2)}
            {interval === "monthly" ? t("storage.perMonth") : t("storage.perYear")}
          </AppText>
        </View>

        <View style={styles.actions}>
          <Button label="Details" onPress={onDetails} size="sm" variant="secondary" style={styles.action} />
          {!isCurrent ? (
            <>
              <Button
                label={busy ? t("common.loading") : cta}
                onPress={() => onSelect("card")}
                disabled={busy}
                size="sm"
                style={styles.action}
              />
              {walletEnabled ? (
                <Button
                  label={busy ? t("common.loading") : "Wallet"}
                  onPress={() => onSelect("wallet")}
                  disabled={busy}
                  size="sm"
                  variant="secondary"
                  style={styles.action}
                />
              ) : null}
            </>
          ) : (
            <View style={styles.currentBadge}>
              <Pill label={t("storage.currentBadge")} tone="success" />
            </View>
          )}
        </View>
      </View>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.xl,
    padding: space.md,
    marginBottom: space.smd,
    gap: space.smd,
  },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titleCol: { flex: 1, paddingRight: space.sm, gap: space.xxs },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  actions: { flexDirection: "row", gap: space.sm },
  action: { flex: 1 },
  currentBadge: { flex: 2, alignItems: "flex-end", justifyContent: "center" },
});
