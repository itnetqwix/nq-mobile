import { useStripe } from "@stripe/stripe-react-native";
import { useCallback, useState } from "react";
import { Platform } from "react-native";
import {
  confirmStorageCheckout,
  createStorageCheckout,
} from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../../config/env";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { getPinSessionToken } from "../../wallet/security/pinSessionStore";
import { stashPendingPayment, clearPendingPayment } from "../../../lib/pendingPaymentGuard";

export type StorageCheckoutInterval = "monthly" | "yearly";

export function useStorageCheckoutFlow() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [busy, setBusy] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const subscribe = useCallback(
    async (
      planId: string,
      interval: StorageCheckoutInterval,
      paymentMethod: "card" | "wallet" = "card"
    ) => {
      // Defense in depth: UI is hidden on iOS, but never start a digital-plan
      // purchase outside Apple IAP (Guideline 3.1.1).
      if (!canPurchaseLockerPlans()) {
        return {
          ok: false as const,
          message: "Locker plans can't be purchased in the iOS app.",
        };
      }
      setBusy(true);
      setBusyPlanId(planId);
      try {
        if (paymentMethod === "wallet") {
          const pinSessionToken = (await getPinSessionToken()) ?? undefined;
          const result = await createStorageCheckout(planId, interval, {
            paymentMethod: "wallet",
            pinSessionToken,
          });
          if (!result?.ok && !result?.periodEnd) {
            throw new Error("Wallet payment could not be completed.");
          }
          return {
            ok: true as const,
            periodEnd: result.periodEnd ? String(result.periodEnd) : undefined,
            paymentMethod: "wallet" as const,
          };
        }

        const intent = await createStorageCheckout(planId, interval, {
          paymentMethod: "card",
        });
        if (intent?.scheduledDowngrade) {
          // Lower tier: nothing is charged now; it switches at the next renewal.
          return {
            ok: true as const,
            paymentMethod: "card" as const,
            scheduled: {
              plan: intent.scheduledPlan,
              effectiveAt: intent.effectiveAt,
              overQuotaBytes: intent.overQuotaBytesAfterChange ?? 0,
            },
          };
        }
        if (!intent?.client_secret) {
          throw new Error("Payment could not be started.");
        }
        const { error: initErr } = await initPaymentSheet({
          paymentIntentClientSecret: intent.client_secret,
          merchantDisplayName: "NetQwix",
          allowsDelayedPaymentMethods: false,
          returnURL: "netqwix://storage-checkout",
          applePay:
            Platform.OS === "ios" && !!STRIPE_APPLE_MERCHANT_IDENTIFIER
              ? { merchantCountryCode: "US" }
              : undefined,
          googlePay:
            Platform.OS === "android"
              ? { merchantCountryCode: "US", testEnv: __DEV__ }
              : undefined,
        });
        if (initErr) throw new Error(initErr.message);
        void stashPendingPayment("storage");
        const { error: payErr } = await presentPaymentSheet();
        if (payErr) {
          void clearPendingPayment("storage");
          if (payErr.code === "Canceled") return { ok: false as const, canceled: true };
          throw new Error(payErr.message);
        }

        const confirmed = await confirmStorageCheckout({
          paymentIntentId: intent.paymentIntentId,
          subscriptionId: intent.subscriptionId,
        });
        void clearPendingPayment("storage");
        return {
          ok: true as const,
          paymentMethod: "card" as const,
          periodEnd: confirmed?.periodEnd
            ? String(confirmed.periodEnd)
            : undefined,
          planId: confirmed?.planId,
        };
      } catch (e) {
        // Note: if this throws after presentPaymentSheet succeeded (confirmStorageCheckout
        // failed post-charge), the pending flag is deliberately left in place so
        // PendingPaymentResumeBridge can surface it — the user may have been charged.
        return {
          ok: false as const,
          message: getApiErrorMessage(e, "Payment failed."),
        };
      } finally {
        setBusy(false);
        setBusyPlanId(null);
      }
    },
    [initPaymentSheet, presentPaymentSheet]
  );

  return { busy, busyPlanId, subscribe };
}
