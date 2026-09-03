import {
  PlatformPay,
  confirmPlatformPayPayment,
  isPlatformPaySupported,
  useStripe,
} from "@stripe/stripe-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../../config/env";
import {
  confirmTopUp,
  createTopUpIntent,
  waitForTopUpSettled,
  type TopUpIntentResult,
} from "../walletApi";
import {
  finalizeTopUpSettlement,
  parseTopUpIntent,
  validateTopUpAmount,
  type TopUpFlowResult,
} from "./walletTopUpFlowLogic";

const PENDING_TOPUP_KEY = "@netqwix/pending_topup";

export type TopUpFlowPhase = "idle" | "presenting" | "confirming" | "succeeded" | "failed" | "canceled";

export type { TopUpFlowResult };

export type TopUpBonusPreview = {
  bonusAmountMinor: number;
  label: string;
};

export function useWalletTopUpFlow() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [phase, setPhase] = useState<TopUpFlowPhase>("idle");
  const [nativePaySupported, setNativePaySupported] = useState(false);
  const [bonusPreview, setBonusPreview] = useState<TopUpBonusPreview | null>(null);
  const resumedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (Platform.OS === "ios" && !STRIPE_APPLE_MERCHANT_IDENTIFIER) {
        return;
      }
      try {
        const ok = await isPlatformPaySupported({
          applePay: Platform.OS === "ios" ? { merchantCountryCode: "US" } : undefined,
          googlePay: Platform.OS === "android" ? { testEnv: __DEV__ } : undefined,
        });
        if (mounted) setNativePaySupported(ok);
      } catch {
        // not supported
      }
    })();
    return () => { mounted = false; };
  }, []);

  // Resume a pending top-up that survived an app kill or 3DS redirect
  useEffect(() => {
    if (resumedRef.current) return;
    resumedRef.current = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PENDING_TOPUP_KEY);
        if (!raw) return;
        const { topupId, amountDollars }: { topupId: string; amountDollars: number } = JSON.parse(raw);
        await AsyncStorage.removeItem(PENDING_TOPUP_KEY);
        setPhase("confirming");
        const result = await finalizeTopUpSettlement(topupId, amountDollars, {
          confirmTopUp,
          waitForTopUpSettled,
        });
        if (result.ok) setPhase("succeeded");
        else setPhase("failed");
      } catch {
        // Not resumable — ignore
      }
    })();
  }, []); // ponytail: no deps needed; one-shot on mount

  const presentStripeSheet = useCallback(
    async (intent: TopUpIntentResult, amountDollars: number) => {
      if (!intent.client_secret) {
        throw new Error("Payment could not be started. Missing client secret.");
      }

      const { error: initErr } = await initPaymentSheet({
        paymentIntentClientSecret: intent.client_secret,
        merchantDisplayName: "NetQwix",
        allowsDelayedPaymentMethods: false,
        returnURL: "netqwix://wallet-topup",
        defaultBillingDetails: {
          name: "NetQwix member",
        },
        applePay:
          Platform.OS === "ios" && !!STRIPE_APPLE_MERCHANT_IDENTIFIER
            ? {
                merchantCountryCode: "US",
              }
            : undefined,
        googlePay:
          Platform.OS === "android"
            ? {
                merchantCountryCode: "US",
                testEnv: __DEV__,
              }
            : undefined,
      });

      if (initErr) {
        throw new Error(initErr.message);
      }

      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        if (payErr.code === "Canceled") {
          return { canceled: true as const };
        }
        throw new Error(payErr.message);
      }
      return { canceled: false as const };
    },
    [initPaymentSheet, presentPaymentSheet]
  );

  const runTopUp = useCallback(
    async (amountDollars: number): Promise<TopUpFlowResult> => {
      const validation = validateTopUpAmount(amountDollars);
      if (validation) return validation;

      const amountMinor = Math.round(amountDollars * 100);
      setPhase("idle");

      let intent: TopUpIntentResult;
      try {
        intent = await createTopUpIntent(amountMinor);
        // Surface bonus preview if the API returned it
        if (intent.bonus_amount_minor && intent.bonus_amount_minor > 0) {
          setBonusPreview({
            bonusAmountMinor: intent.bonus_amount_minor,
            label: intent.bonus_label ?? `+$${(intent.bonus_amount_minor / 100).toFixed(0)} bonus`,
          });
        } else {
          setBonusPreview(null);
        }
      } catch (e) {
        return {
          ok: false,
          code: "failed",
          message: getApiErrorMessage(e, "Could not start top-up."),
        };
      }

      const parsed = parseTopUpIntent(intent);
      if ("ok" in parsed) return parsed;
      const { topupId } = parsed;

      // Persist before showing the sheet — survives a 3DS redirect kill
      try {
        await AsyncStorage.setItem(PENDING_TOPUP_KEY, JSON.stringify({ topupId, amountDollars }));
      } catch { /* best effort */ }

      setPhase("presenting");
      try {
        const sheet = await presentStripeSheet(intent, amountDollars);
        if (sheet.canceled) {
          await AsyncStorage.removeItem(PENDING_TOPUP_KEY).catch(() => {});
          setPhase("canceled");
          return { ok: false, code: "canceled", message: "Payment canceled." };
        }
      } catch (e) {
        await AsyncStorage.removeItem(PENDING_TOPUP_KEY).catch(() => {});
        setPhase("failed");
        return {
          ok: false,
          code: "failed",
          message: getApiErrorMessage(e, "Card payment failed."),
        };
      }

      setPhase("confirming");
      const result = await finalizeTopUpSettlement(topupId, amountDollars, {
        confirmTopUp,
        waitForTopUpSettled,
      });
      await AsyncStorage.removeItem(PENDING_TOPUP_KEY).catch(() => {});
      if (result.ok) setPhase("succeeded");
      else if (result.code === "failed") setPhase("failed");
      else setPhase("confirming");
      return result;
    },
    [presentStripeSheet]
  );

  const runNativePayTopUp = useCallback(
    async (amountDollars: number): Promise<TopUpFlowResult> => {
      const validation = validateTopUpAmount(amountDollars);
      if (validation) return validation;

      const amountMinor = Math.round(amountDollars * 100);
      setPhase("presenting");

      let intent: TopUpIntentResult;
      try {
        intent = await createTopUpIntent(amountMinor);
      } catch (e) {
        setPhase("failed");
        return {
          ok: false,
          code: "failed",
          message: getApiErrorMessage(e, "Could not start top-up."),
        };
      }

      const parsed = parseTopUpIntent(intent);
      if ("ok" in parsed) {
        setPhase("failed");
        return parsed;
      }
      const { topupId } = parsed;

      try {
        const result = await confirmPlatformPayPayment(intent.client_secret, {
          applePay: {
            cartItems: [
              {
                label: "NetQwix Wallet Top-up",
                amount: amountDollars.toFixed(2),
                paymentType: PlatformPay.PaymentType.Immediate,
              },
            ],
            merchantCountryCode: "US",
            currencyCode: "USD",
          },
          googlePay: {
            testEnv: __DEV__,
            merchantName: "NetQwix",
            merchantCountryCode: "US",
            currencyCode: "USD",
          },
        });

        if (result.error) {
          if (String(result.error.code) === "Canceled") {
            setPhase("canceled");
            return { ok: false, code: "canceled", message: "Payment canceled." };
          }
          setPhase("failed");
          return { ok: false, code: "failed", message: result.error.message };
        }
      } catch (e) {
        setPhase("failed");
        return {
          ok: false,
          code: "failed",
          message: getApiErrorMessage(e, "Payment failed."),
        };
      }

      setPhase("confirming");
      const result = await finalizeTopUpSettlement(topupId, amountDollars, {
        confirmTopUp,
        waitForTopUpSettled,
      });
      if (result.ok) setPhase("succeeded");
      else if (result.code === "failed") setPhase("failed");
      else setPhase("confirming");
      return result;
    },
    []
  );

  return { phase, runTopUp, runNativePayTopUp, nativePaySupported, setPhase, bonusPreview };
}
