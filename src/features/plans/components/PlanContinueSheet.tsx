import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, Linking, StyleSheet, Switch, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Sheet } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { navigateToStoragePlan } from "../../../navigation/navigationRef";
import { space, useThemeColors } from "../../../theme";
import { createStoragePortalSession, resumeStoragePlan, type ContinuePromptKind } from "../../home/api/homeApi";
import { useAutopayToggle } from "../hooks/useAutopayToggle";
import { usePlanContinuePrompt } from "../hooks/usePlanContinuePrompt";
import { usePlanSheet } from "../PlanSheetContext";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";

const COPY_KEY: Record<ContinuePromptKind, string> = {
  payment_failed: "paymentFailed",
  autopay_failed: "autopayFailed",
  ending: "ending",
  renews_soon: "renewsSoon",
  ended: "ended",
};

/**
 * Account notice about the plan (not a growth prompt): payment failed, autopay failed, ending,
 * renewing soon, ended. Mounted once at the app root; `usePlanContinuePrompt` decides when.
 * iOS gets plain information only: no price, no purchase button, no link (Apple 3.1.1).
 */
export function PlanContinueSheet() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const queryClient = useQueryClient();
  const { openPlans } = usePlanSheet();
  const { visible, info, snooze, finish } = usePlanContinuePrompt();
  const autopay = useAutopayToggle(info);
  const [busy, setBusy] = useState(false);

  if (!visible || !info) return <>{autopay.pinModal}</>;

  const { prompt, variant } = visible;
  const plan = info.planLabel || info.lapsedPlan || "";
  const dateIso = prompt.endsAt ?? info.periodEnd ?? null;
  const date = dateIso ? new Date(dateIso).toLocaleDateString() : "";
  const key = COPY_KEY[prompt.kind];
  const isInfo = variant === "info";

  const title = t(`plans.continue.${key}.title`, { plan, date });
  const body = isInfo
    ? t(`plans.continue.info.${key}`, { plan, date })
    : t(`plans.continue.${key}.body`, { plan, date });

  const run = async (action: string, fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
      finish(action);
    } catch (e) {
      haptics.error();
      Alert.alert("", getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });

  /** This sheet closes first: iOS drops a modal presented while another is still on screen. */
  const openPlansNext: typeof openPlans = (reason, planId) => {
    setTimeout(() => openPlans(reason, planId), 600);
  };

  const openBilling = () =>
    run("update_payment", async () => {
      if (info.actions?.canManageBilling && canPurchaseLockerPlans()) {
        const { url } = await createStoragePortalSession();
        if (url) await Linking.openURL(url);
      } else {
        navigateToStoragePlan();
      }
    });

  const renew = () =>
    run("renew", () => {
      openPlansNext("endingSoon", info.planId === "free" ? null : info.planId);
    });

  const resume = () =>
    run("resume", async () => {
      await resumeStoragePlan();
      await refresh();
    });

  let primary: { label: string; onPress: () => void } | null = null;
  let secondary: { label: string; onPress: () => void } | null = null;
  if (!isInfo) {
    switch (prompt.kind) {
      case "payment_failed":
        primary = { label: t("plans.continue.updatePayment"), onPress: () => void openBilling() };
        break;
      case "autopay_failed":
        primary = { label: t("plans.continue.renew"), onPress: () => void renew() };
        break;
      case "ending":
        primary = info.actions?.canResume
          ? { label: t("plans.continue.keepPlan"), onPress: () => void resume() }
          : { label: t("plans.continue.renew"), onPress: () => void renew() };
        break;
      case "renews_soon":
        primary = { label: t("plans.continue.gotIt"), onPress: () => finish("ack") };
        secondary = {
          label: t("plans.continue.manage"),
          onPress: () => {
            navigateToStoragePlan();
            finish("manage");
          },
        };
        break;
      case "ended":
        primary = {
          label: t("plans.continue.choosePlan"),
          onPress: () => {
            openPlansNext("winBack", info.lapsedPlan && info.lapsedPlan !== "free" ? info.lapsedPlan : "plus_5gb");
            finish("choose_plan");
          },
        };
        break;
    }
  } else {
    primary = { label: t("plans.continue.gotIt"), onPress: () => finish("ack") };
  }

  // Wallet plans can opt in to auto-renew right here; card plans use "Keep my plan".
  const showSwitch =
    !isInfo &&
    (prompt.kind === "ending" || prompt.kind === "autopay_failed") &&
    info.autopay?.canToggle &&
    info.autopay.method === "wallet";

  return (
    <>
      <Sheet visible onClose={snooze} title={title} description={body} showClose>
        <View style={styles.body}>
          {showSwitch ? (
            <View style={[styles.switchRow, { backgroundColor: c.surfaceMuted }]}>
              <AppText variant="bodyMdStrong" style={{ color: c.textHeading, flex: 1 }}>
                {t("plans.continue.autopayToggle")}
              </AppText>
              <Switch
                value={!!info.autopay?.enabled}
                onValueChange={autopay.toggle}
                disabled={autopay.busy}
                accessibilityLabel={t("plans.autopay.a11y")}
              />
            </View>
          ) : null}
          <View style={styles.actions}>
            {primary ? <Button label={primary.label} onPress={primary.onPress} loading={busy} disabled={busy} /> : null}
            {secondary ? <Button label={secondary.label} variant="secondary" onPress={secondary.onPress} disabled={busy} /> : null}
            {!isInfo && prompt.kind !== "renews_soon" ? (
              <Button label={t("plans.continue.later")} variant="ghost" onPress={snooze} disabled={busy} />
            ) : null}
          </View>
        </View>
      </Sheet>
      {autopay.pinModal}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderRadius: 16 },
  actions: { gap: space.sm },
});
