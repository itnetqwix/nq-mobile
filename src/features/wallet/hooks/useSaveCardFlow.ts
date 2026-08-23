import { useStripe } from "@stripe/stripe-react-native";
import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../../config/env";
import { completeCardSetup, createCardSetupIntent } from "../walletApi";

export type SaveCardFlowResult =
  | { ok: true }
  | { ok: false; code: "canceled" | "failed"; message: string };

export function useSaveCardFlow() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [busy, setBusy] = useState(false);

  const runSaveCard = useCallback(async (): Promise<SaveCardFlowResult> => {
    setBusy(true);
    try {
      const intent = await createCardSetupIntent();
      const { error: initErr } = await initPaymentSheet({
        setupIntentClientSecret: intent.clientSecret,
        merchantDisplayName: "NetQwix",
        allowsDelayedPaymentMethods: false,
        returnURL: "netqwix://wallet-save-card",
        defaultBillingDetails: {
          name: "NetQwix member",
        },
        applePay:
          Platform.OS === "ios" && !!STRIPE_APPLE_MERCHANT_IDENTIFIER
            ? { merchantCountryCode: "US" }
            : undefined,
        googlePay:
          Platform.OS === "android"
            ? { merchantCountryCode: "US", testEnv: __DEV__ }
            : undefined,
      });

      if (initErr) {
        return {
          ok: false,
          code: "failed",
          message: initErr.message ?? "Could not open card setup.",
        };
      }

      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        if (payErr.code === "Canceled") {
          return { ok: false, code: "canceled", message: "Canceled." };
        }
        return {
          ok: false,
          code: "failed",
          message: payErr.message ?? "Could not save card.",
        };
      }

      await completeCardSetup(intent.setupIntentId);
      return { ok: true };
    } catch (e: unknown) {
      return {
        ok: false,
        code: "failed",
        message: getApiErrorMessage(e, "Could not save card."),
      };
    } finally {
      setBusy(false);
    }
  }, [initPaymentSheet, presentPaymentSheet]);

  return { busy, runSaveCard };
}
