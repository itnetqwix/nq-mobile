import { useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { Alert } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { setStorageAutopay, type StoragePlanInfo } from "../../home/api/homeApi";
import { PinVerifyModal } from "../../wallet/security/PinVerifyModal";
import { formatPlanDate } from "../planPromptCopy";
import { requireValidPinSession } from "../../wallet/security/useWalletPinSession";

/** `$3.99` from the server's renewal price; falls back to the catalog price for the current interval. */
export function renewalAmountLabel(info: StoragePlanInfo | undefined): string {
  const cents = info?.autopay?.amountCents;
  if (cents != null && cents > 0) return `$${(cents / 100).toFixed(2)}`;
  const plan = info?.plans.find((p) => p.id === info.planId);
  if (!plan) return "";
  const price = info?.billingInterval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
  return `$${price.toFixed(2)}`;
}

export function autopayDateLabel(info: StoragePlanInfo | undefined): string {
  // After a failed payment access runs to the end of the grace window, not the billing period.
  const graceEnd = info?.billingStatus === "past_due" ? info.graceEndsAt : null;
  return formatPlanDate(graceEnd ?? info?.autopay?.nextChargeAt ?? info?.periodEnd);
}

/**
 * One Auto-renew switch for every plan. Card plans map to resume / cancel-at-period-end on the
 * server. Wallet plans are opt-in: the exact amount and date are confirmed first, and turning it
 * ON needs a verified wallet PIN session because it authorises future charges. For the same reason
 * ON does nothing where the app may not sell plans (store builds); OFF always works.
 * Render `pinModal` once next to the switch.
 */
export function useAutopayToggle(info: StoragePlanInfo | undefined) {
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [pinVisible, setPinVisible] = useState(false);

  const apply = useCallback(
    async (enabled: boolean, token?: string | null) => {
      setBusy(true);
      try {
        await setStorageAutopay(enabled, token);
        await queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      } catch (e) {
        Alert.alert(t("plans.autopay.error"), getApiErrorMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [queryClient, t]
  );

  const turnOn = useCallback(async () => {
    if (info?.autopay?.method !== "wallet") {
      await apply(true);
      return;
    }
    const token = await requireValidPinSession();
    if (token) await apply(true, token);
    else setPinVisible(true);
  }, [info?.autopay?.method, apply]);

  const toggle = useCallback(
    (next: boolean) => {
      if (!info?.autopay?.canToggle || busy) return;
      if (next && !canPurchaseLockerPlans()) return;
      const plan = info.planLabel || "";
      const date = autopayDateLabel(info);
      if (!next) {
        Alert.alert(t("plans.autopay.turnOffTitle"), t("plans.autopay.turnOffBody", { plan, date }), [
          { text: t("plans.autopay.keepOn"), style: "cancel" },
          { text: t("plans.autopay.turnOff"), style: "destructive", onPress: () => void apply(false) },
        ]);
        return;
      }
      if (info.autopay.method === "wallet") {
        Alert.alert(
          t("plans.autopay.turnOnTitle"),
          t("plans.autopay.turnOnBodyWallet", { plan, date, amount: renewalAmountLabel(info) }),
          [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("plans.autopay.turnOn"), onPress: () => void turnOn() },
          ]
        );
        return;
      }
      void turnOn();
    },
    [info, busy, apply, turnOn, t]
  );

  const pinModal = (
    <PinVerifyModal
      visible={pinVisible}
      title={t("plans.autopay.pinTitle")}
      onClose={() => setPinVisible(false)}
      onVerified={(token) => {
        setPinVisible(false);
        void apply(true, token);
      }}
    />
  );

  return { busy, toggle, pinModal };
}
