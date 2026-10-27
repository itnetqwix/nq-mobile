import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Sheet } from "../../../../components/ui";
import { formatPlanSubtitle, planChangeCta, type planBullets } from "../../../../lib/locker/planDisplay";
import { space, useThemeColors } from "../../../../theme";
import type { StoragePlanInfo } from "../../../home/api/homeApi";
import type { StorageCheckoutInterval } from "../../hooks/useStorageCheckoutFlow";

type Props = {
  plan: StoragePlanInfo["plans"][number] | undefined;
  copy: ReturnType<typeof planBullets> | null;
  interval: StorageCheckoutInterval;
  currentPlanId: string | undefined;
  busy: boolean;
  onClose: () => void;
  onSelect: () => void;
};

/** Bottom sheet with a plan's description and feature list; the action sits in a pinned footer. */
export function PlanDetailsSheet({ plan, copy, interval, currentPlanId, busy, onClose, onSelect }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const visible = !!plan && !!copy;
  const price = plan ? (interval === "monthly" ? plan.monthlyPrice : plan.yearlyPrice) : 0;
  const isCurrent = currentPlanId === plan?.id;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={plan?.label}
      description={copy?.description}
      showClose
      footer={
        plan ? (
          isCurrent ? (
            <AppText variant="caption" tone="muted" style={styles.current}>
              {t("storage.currentBadge")}
            </AppText>
          ) : (
            <Button
              label={planChangeCta(currentPlanId, plan.id)}
              onPress={onSelect}
              disabled={busy}
              loading={busy}
            />
          )
        ) : null
      }
    >
      {plan && copy ? (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <AppText variant="captionStrong" tone="muted">
            {formatPlanSubtitle(plan)} · ${price.toFixed(2)}
            {interval === "monthly" ? "/mo" : "/yr"}
          </AppText>
          {copy.features.map((f) => (
            <View key={f} style={styles.feature}>
              <View style={[styles.dot, { backgroundColor: c.brandAccent }]} />
              <AppText variant="bodyMd" style={styles.featureText}>
                {f}
              </AppText>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 320 },
  feature: { flexDirection: "row", gap: space.sm, marginTop: space.smd, alignItems: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: space.sm },
  featureText: { flex: 1 },
  current: { textAlign: "center" },
});
