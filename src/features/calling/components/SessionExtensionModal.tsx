/**
 * SessionExtensionModal (trainee)
 * ─────────────────────────────────────────────────────────────────────────────
 * Three-state modal driven by `useSessionExtensionFlow`:
 *
 *   1. "Request"    — chip picker (5/10/15/30) + price preview + "Ask coach"
 *   2. "Awaiting"   — spinner + countdown to trainer auto-decline, cancel CTA
 *   3. "Payment"    — auto-starts wallet→mixed→card after accept (PIN gates only)
 *
 * Phase transitions arrive via socket events through the hook; this component
 * never holds the source of truth for the request itself.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchSessionPricingQuote } from "../../payments/fetchSessionPricingQuote";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { resolveTraineeBillingAddress } from "../../payments/resolveTraineeBillingAddress";
import { radii, space, typography } from "../../../theme";
import { meetingTheme } from "../meetingTheme";
import { PricingBreakdownSummary } from "../../payments/PricingBreakdownSummary";
import type { ExtensionOptions, ExtensionQuote } from "../sessionExtensionApi";
import { fetchSessionExtensionOptions } from "../sessionExtensionApi";
import type { UseSessionExtensionFlow } from "../useSessionExtensionFlow";
import { SavedCardHint } from "../../../components/payments/SavedCardHint";
import { useDefaultSavedCard } from "../../wallet/hooks/useDefaultSavedCard";
import { useWalletPaymentOption } from "../../wallet/hooks/useWalletPaymentOption";
import { computeWalletPaymentOption } from "../../wallet/hooks/walletPaymentOptionLogic";
import { WalletPinSetupBanner } from "../../wallet/components/WalletPinSetupBanner";
import { resolveWalletPinSessionForPayment } from "../../wallet/security/walletPinPaymentFlow";
import { navigateToWalletSecurity } from "../../../navigation/navigationRef";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { resolveMixedPortions } from "../../payments/wizardPaymentLogic";
import { extensionDismissPrompt } from "../sessionExtensionFlowLogic";
import { resolveExtensionAutoPay } from "../resolveExtensionAutoPay";
import { EXTEND_PROMPT_SECONDS } from "../sessionExtensionWindows";
import { Icon } from "@/components/ui";
import {
  validatePromoCode,
} from "../../promo/validatePromoApi";

const FALLBACK_EXTENSION_DURATIONS = [5, 10, 15, 30] as const;
const EXTENSION_MANUAL_PAY_ONLY = false;

export type ExtensionPickerPrefetch = {
  options: ExtensionOptions | null;
  loadingOptions: boolean;
  loadOptions: (opts?: { force?: boolean }) => Promise<ExtensionOptions | null>;
  getCachedQuote: (minutes: number) => ExtensionQuote | null;
};

type Props = {
  visible: boolean;
  sessionId: string;
  trainerId?: string;
  remainingSeconds: number | null;
  /** Initial chip selection when the modal opens (defaults to 10 min). */
  defaultMinutes?: number;
  flow: UseSessionExtensionFlow;
  /** Warmed options/quotes from useExtensionPickerPrefetch (avoids cold open). */
  extensionPrefetch?: ExtensionPickerPrefetch;
  onDismiss: () => void;
  /** Optional: navigate trainee to wallet top-up when balance is short. */
  onAddFunds?: (shortfallDollars: number) => void;
};

function formatCountdown(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function useCountdownToIso(iso: string | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return 0;
  const target = new Date(iso).getTime();
  return Math.max(0, Math.floor((target - now) / 1000));
}

export function SessionExtensionModal({
  visible,
  sessionId,
  trainerId,
  remainingSeconds,
  defaultMinutes = 10,
  flow,
  extensionPrefetch,
  onDismiss,
  onAddFunds,
}: Props) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [minutes, setMinutes] = useState<number>(defaultMinutes);
  const [quote, setQuote] = useState<ExtensionQuote | null>(null);
  const [options, setOptions] = useState<ExtensionOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"wallet" | "card">("wallet");
  const [pin, setPin] = useState("");
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [couponCode, setCouponCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoValidating, setPromoValidating] = useState(false);

  const durationChoices = useMemo(() => {
    const fromServer = options?.allowedDurations?.filter((m) => m > 0) ?? [];
    return fromServer.length > 0 ? fromServer : [...FALLBACK_EXTENSION_DURATIONS];
  }, [options?.allowedDurations]);

  const userStripeId = String(
    (user as Record<string, unknown>)?.stripe_account_id ?? ""
  );
  const billingAddress = useMemo(
    () => resolveTraineeBillingAddress(user as Record<string, unknown> | null),
    [user]
  );

  const { state, fetchQuote, requestExtension, cancelRequest, payAndConfirm } = flow;
  const { phase, request, message } = state;

  const extensionChargeTotal = useMemo(() => {
    if (request?.chargeTotalCents != null) return request.chargeTotalCents / 100;
    const fromQuote = chargeTotalDollars(quote?.pricingQuote ?? null);
    if (fromQuote != null) return fromQuote;
    return Number(request?.amount ?? quote?.amount ?? 0);
  }, [quote, request?.amount, request?.chargeTotalCents]);

  const extensionChargeMinor = useMemo(
    () =>
      request?.chargeTotalCents ??
      quote?.pricingQuote?.chargeTotalCents ??
      Math.round(extensionChargeTotal * 100),
    [
      request?.chargeTotalCents,
      quote?.pricingQuote?.chargeTotalCents,
      extensionChargeTotal,
    ]
  );

  const sessionSubtotalDollars = useMemo(
    () =>
      Number(
        (quote?.sessionSubtotalCents ?? request?.sessionSubtotalCents ?? 0) /
          100 || request?.amount || quote?.amount || 0
      ),
    [quote?.sessionSubtotalCents, request?.sessionSubtotalCents, request?.amount, quote?.amount]
  );

  const appliedCoupon =
    promoApplied && couponCode.trim() ? couponCode.trim() : undefined;

  const wallet = useWalletPaymentOption(extensionChargeTotal, paymentMethod === "wallet", billingAddress.country);
  const mixedSplit = useMemo(
    () => resolveMixedPortions(extensionChargeTotal, wallet.available),
    [extensionChargeTotal, wallet.available]
  );
  const canPayExtensionMixed = wallet.walletPayEnabled && mixedSplit.canPayMixed;
  const payDisabled =
    phase === "paying" ||
    wallet.needsPinSetup ||
    (paymentMethod === "wallet" &&
      extensionChargeTotal > 0 &&
      !wallet.canPayWithWallet &&
      !canPayExtensionMixed);
  const savedCard = useDefaultSavedCard(
    (phase === "awaiting_payment" || phase === "paying") && extensionChargeTotal > 0
  );

  useEffect(() => {
    if (wallet.storedPinToken && !pinSessionToken) {
      setPinSessionToken(wallet.storedPinToken);
    }
  }, [wallet.storedPinToken, pinSessionToken]);

  useEffect(() => {
    if (phase === "awaiting_payment") {
      setCouponCode("");
      setPromoApplied(false);
      setPromoError(null);
    }
  }, [phase, request?.requestId]);

  const applyPromo = useCallback(async () => {
    const code = couponCode.trim();
    if (!code) return;
    setPromoValidating(true);
    setPromoError(null);
    try {
      const res = await validatePromoCode({
        code,
        booking_type: "session_extension",
        amount: sessionSubtotalDollars,
        trainer_id: trainerId,
      });
      if (res.valid) {
        setPromoApplied(true);
      } else {
        setPromoApplied(false);
        setPromoError(res.reason ?? "Invalid promo code.");
      }
    } catch (e) {
      setPromoApplied(false);
      setPromoError(getApiErrorMessage(e, "Could not validate promo code."));
    } finally {
      setPromoValidating(false);
    }
  }, [couponCode, sessionSubtotalDollars, trainerId]);

  const expiryCountdown = useCountdownToIso(request?.expiresAt ?? null);

  const applyExtensionOptions = useCallback(
    (opts: ExtensionOptions) => {
      setOptions(opts);
      if (!opts.allowed) {
        setQuoteError(opts.reason ?? "Extension not available right now.");
      } else if (opts.allowedDurations?.length) {
        setMinutes((prev) =>
          opts.allowedDurations.includes(prev)
            ? prev
            : opts.allowedDurations[0] ?? defaultMinutes
        );
      }
    },
    [defaultMinutes]
  );

  const prefetchOptions = extensionPrefetch?.options ?? null;
  const prefetchLoadingOptions = extensionPrefetch?.loadingOptions ?? false;
  const prefetchLoadOptions = extensionPrefetch?.loadOptions;
  const prefetchGetCachedQuote = extensionPrefetch?.getCachedQuote;

  /** Load server-driven duration chips when the modal opens. */
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;

    const finish = () => {
      if (!cancelled) setOptionsLoading(false);
    };

    if (prefetchOptions) {
      applyExtensionOptions(prefetchOptions);
      setOptionsLoading(prefetchLoadingOptions);
      if (!prefetchLoadingOptions) return;
    }

    setOptionsLoading(true);

    const request = prefetchLoadOptions
      ? prefetchLoadOptions({ force: !prefetchOptions })
      : fetchSessionExtensionOptions(sessionId).then((opts) => opts);

    void request
      .then((opts) => {
        if (cancelled || !opts) return;
        applyExtensionOptions(opts);
      })
      .catch(() => {
        if (!cancelled) setOptions(null);
      })
      .finally(finish);

    return () => {
      cancelled = true;
    };
  }, [
    visible,
    sessionId,
    defaultMinutes,
    prefetchOptions,
    prefetchLoadingOptions,
    prefetchLoadOptions,
    applyExtensionOptions,
  ]);

  /** Refresh the price preview whenever the chip changes (only matters in the
   *  request phase; the server snapshot already carries the locked-in price
   *  during awaiting/paying). */
  useEffect(() => {
    if (!visible) return;
    if (phase !== "idle" && phase !== "error" && phase !== "rejected" && phase !== "cancelled" && phase !== "expired") return;
    let cancelled = false;
    setQuoteError(null);

    const enrichPricing = async (base: ExtensionQuote): Promise<ExtensionQuote> => {
      if (!base.allowed || !trainerId || !(base.amount > 0)) return base;
      try {
        const pricingQuote = await fetchSessionPricingQuote({
          productType: "session_extension",
          sessionSubtotalCents: Math.round(base.amount * 100),
          trainerId,
          user: user as Record<string, unknown>,
          paymentMethodHint: paymentMethod === "wallet" ? "wallet_us" : "card_domestic_us",
        });
        return { ...base, pricingQuote };
      } catch {
        return base;
      }
    };

    const cached = prefetchGetCachedQuote?.(minutes) ?? null;
    if (cached) {
      // Paint immediately; enrich breakdown in the background without clearing amount.
      setQuote(cached);
      if (!cached.allowed) {
        setQuoteError(cached.reason ?? "Not available right now.");
      }
      setQuoteLoading(false);
      void enrichPricing(cached).then((enriched) => {
        if (cancelled) return;
        setQuote(enriched);
      });
      return () => {
        cancelled = true;
      };
    }

    setQuoteLoading(true);

    fetchQuote(minutes)
      .then(async (q) => {
        if (cancelled) return;
        // Show base quote as soon as it arrives — don't wait on pricing enrich.
        setQuote(q);
        if (!q.allowed) setQuoteError(q.reason ?? "Not available right now.");
        setQuoteLoading(false);
        const enriched = await enrichPricing(q);
        if (cancelled) return;
        setQuote(enriched);
      })
      .catch((e: any) => {
        if (cancelled) return;
        setQuoteError(
          e?.response?.data?.error ?? e?.message ?? "Could not load price."
        );
        setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    minutes,
    phase,
    fetchQuote,
    trainerId,
    user,
    paymentMethod,
    prefetchGetCachedQuote,
  ]);

  useEffect(() => {
    if (!visible) return;
    if (phase !== "awaiting_payment" && phase !== "paying") return;
    const mins = request?.minutes ?? minutes;
    let cancelled = false;
    fetchQuote(mins, appliedCoupon)
      .then(async (q) => {
        if (cancelled || !q.allowed) return;
        let enriched = q;
        if (trainerId && q.amount > 0) {
          try {
            const pricingQuote = await fetchSessionPricingQuote({
              productType: "session_extension",
              sessionSubtotalCents: Math.round(q.amount * 100),
              trainerId,
              user: user as Record<string, unknown>,
              paymentMethodHint: paymentMethod === "wallet" ? "wallet_us" : "card_domestic_us",
            });
            enriched = { ...q, pricingQuote };
          } catch {
            enriched = q;
          }
        }
        if (!cancelled) setQuote(enriched);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visible, phase, request?.minutes, minutes, fetchQuote, trainerId, user, paymentMethod, appliedCoupon]);

  /** When the trainee dismisses while still pending/awaiting payment, surface
   *  a confirm step instead of silently abandoning a server-side row. */
  const handleClose = useCallback(() => {
    const dismiss = extensionDismissPrompt(phase);
    if (dismiss) {
      Alert.alert(dismiss.title, dismiss.body, [
        { text: "Keep waiting", style: "cancel" },
        {
          text: "Cancel request",
          style: "destructive",
          onPress: async () => {
            await cancelRequest("user_dismissed_modal");
            onDismiss();
          },
        },
      ]);
      return;
    }
    onDismiss();
  }, [cancelRequest, onDismiss, phase]);

  const handleRequest = useCallback(async () => {
    const req = await requestExtension(minutes);
    if (!req) {
      // requestExtension already set an error message; modal stays open.
    }
  }, [minutes, requestExtension]);

  const handlePay = useCallback(async (forced?: "wallet" | "card" | "mixed") => {
    const mode =
      forced ??
      (paymentMethod === "card"
        ? "card"
        : wallet.canPayWithWallet
          ? "wallet"
          : canPayExtensionMixed
            ? "mixed"
            : "card");

    if ((mode === "wallet" || mode === "mixed") && wallet.needsPinSetup) {
      Alert.alert(
        "Set up wallet PIN",
        "Create a 6-digit wallet PIN in Wallet security before paying with wallet.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Set up PIN", onPress: () => navigateToWalletSecurity() },
        ]
      );
      return;
    }

    if (mode === "mixed" && extensionChargeMinor > 0) {
      let token = pinSessionToken ?? wallet.storedPinToken ?? undefined;
      const mixedPinWallet = {
        ...wallet,
        ...computeWalletPaymentOption({
          priceDollars: extensionChargeTotal,
          availableDollars: wallet.available,
          walletPayEnabled: wallet.walletPayEnabled,
          pinSet: wallet.pinSet,
          pinCheckDollars: mixedSplit.walletPortion,
        }),
      };
      const gate = await resolveWalletPinSessionForPayment(mixedPinWallet, pin, token, {
        onSetupPin: navigateToWalletSecurity,
      });
      if (!gate.ok) return;
      token = gate.token;
      if (token && token !== pinSessionToken) {
        setPinSessionToken(token);
        setPin("");
      }
      await payAndConfirm({
        method: "mixed",
        walletAmountDollars: mixedSplit.walletPortion,
        pinSessionToken: token,
        customer: userStripeId || undefined,
        quoteId: request?.quoteId ?? quote?.pricingQuote?.quoteId,
        chargeTotalCents: extensionChargeMinor,
        billingAddress,
        couponCode: appliedCoupon,
      });
      return;
    }

    if (mode === "wallet" && extensionChargeMinor > 0) {
      if (!wallet.canPayWithWallet) {
        if (onAddFunds && wallet.shortfall > 0) {
          Alert.alert(
            "Add funds",
            `You need $${wallet.shortfall.toFixed(2)} more in your wallet, or pay with card.`,
            [
              { text: "Pay with card", onPress: () => setPaymentMethod("card") },
              { text: "Add funds", onPress: () => onAddFunds(wallet.shortfall) },
              { text: "Cancel", style: "cancel" },
            ]
          );
        } else {
          Alert.alert(
            "Wallet balance too low",
            "Pay with card or add funds to your wallet first."
          );
        }
        return;
      }
      let token = pinSessionToken ?? wallet.storedPinToken ?? undefined;
      const gate = await resolveWalletPinSessionForPayment(wallet, pin, token, {
        onSetupPin: navigateToWalletSecurity,
      });
      if (!gate.ok) return;
      token = gate.token;
      if (token && token !== pinSessionToken) {
        setPinSessionToken(token);
        setPin("");
      }
      await payAndConfirm({
        method: "wallet",
        pinSessionToken: token,
        quoteId: request?.quoteId ?? quote?.pricingQuote?.quoteId,
        chargeTotalCents: extensionChargeMinor,
        billingAddress,
        couponCode: appliedCoupon,
      });
      return;
    }

    await payAndConfirm({
      method: "card",
      customer: userStripeId || undefined,
      quoteId: request?.quoteId ?? quote?.pricingQuote?.quoteId,
      chargeTotalCents: extensionChargeMinor,
      billingAddress,
      couponCode: appliedCoupon,
    });
  }, [
    payAndConfirm,
    paymentMethod,
    userStripeId,
    quote?.pricingQuote?.quoteId,
    extensionChargeMinor,
    extensionChargeTotal,
    wallet,
    pin,
    pinSessionToken,
    onAddFunds,
    billingAddress,
    canPayExtensionMixed,
    mixedSplit.walletPortion,
    appliedCoupon,
    request?.quoteId,
  ]);

  /** After trainer accepts: auto-start pay (wallet → mixed → card). PIN gates only. */
  const autoPayKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (EXTENSION_MANUAL_PAY_ONLY) return;
    if (!visible || phase !== "awaiting_payment" || !request?.requestId) return;
    if (autoPayKeyRef.current === request.requestId) return;
    if (wallet.balanceLoading) return;

    const hasToken = Boolean(pinSessionToken || wallet.storedPinToken);
    const mixedPinNeeded = (() => {
      if (!canPayExtensionMixed || wallet.canPayWithWallet) return false;
      const opt = computeWalletPaymentOption({
        priceDollars: extensionChargeTotal,
        availableDollars: wallet.available,
        walletPayEnabled: wallet.walletPayEnabled,
        pinSet: wallet.pinSet,
        pinCheckDollars: mixedSplit.walletPortion,
      });
      return opt.needsPin && !hasToken;
    })();
    const walletPinNeeded =
      wallet.canPayWithWallet && wallet.needsPin && !hasToken;

    const decision = resolveExtensionAutoPay({
      chargeTotal: extensionChargeTotal,
      walletPayEnabled: wallet.walletPayEnabled,
      canPayWithWallet: wallet.canPayWithWallet,
      canPayMixed: canPayExtensionMixed,
      needsPinUnlock: walletPinNeeded || mixedPinNeeded,
      needsPinSetup:
        (wallet.canPayWithWallet || canPayExtensionMixed) && wallet.needsPinSetup,
    });

    autoPayKeyRef.current = request.requestId;
    if (decision.action !== "pay") {
      setPaymentMethod("wallet");
      return;
    }
    setPaymentMethod(decision.method === "card" ? "card" : "wallet");
    void handlePay(decision.method);
  }, [
    visible,
    phase,
    request?.requestId,
    extensionChargeTotal,
    wallet,
    canPayExtensionMixed,
    mixedSplit.walletPortion,
    pinSessionToken,
    handlePay,
    wallet.balanceLoading,
  ]);

  /** PIN entered after accept → continue auto-pay without a second tap. */
  const pinAutoKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!visible || phase !== "awaiting_payment") return;
    if (pin.length !== 6 || !request?.requestId) return;
    const key = `${request.requestId}:${pin}`;
    if (pinAutoKeyRef.current === key) return;
    pinAutoKeyRef.current = key;
    void handlePay(wallet.canPayWithWallet ? "wallet" : "mixed");
  }, [pin, visible, phase, request?.requestId, wallet.canPayWithWallet, handlePay]);

  const handleRetryPayment = useCallback(async () => {
    const mins = request?.minutes ?? minutes;
    try {
      const q = await fetchQuote(mins);
      let enriched = q;
      if (q.allowed && trainerId && q.amount > 0) {
        const pricingQuote = await fetchSessionPricingQuote({
          productType: "session_extension",
          sessionSubtotalCents: Math.round(q.amount * 100),
          trainerId,
          user: user as Record<string, unknown>,
          paymentMethodHint: canPayExtensionMixed ? "card_domestic_us" : paymentMethod === "wallet" ? "wallet_us" : "card_domestic_us",
        });
        enriched = { ...q, pricingQuote };
      }
      setQuote(enriched);
    } catch {
      /* keep existing quote */
    }
    await handlePay();
  }, [
    request?.minutes,
    minutes,
    fetchQuote,
    trainerId,
    user,
    paymentMethod,
    canPayExtensionMixed,
    handlePay,
  ]);

  // Auto-dismiss on terminal success.
  useEffect(() => {
    if (!visible) return;
    if (phase === "applied") {
      const id = setTimeout(() => onDismiss(), 1200);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [phase, visible, onDismiss]);

  const inExtendWindow = useMemo(() => {
    if (remainingSeconds == null) return true;
    return remainingSeconds <= EXTEND_PROMPT_SECONDS || remainingSeconds <= 0;
  }, [remainingSeconds]);

  const renderHeader = (label: string) => (
    <View style={styles.header}>
      <Icon name="time-outline" size={22} color={meetingTheme.primary} />
      <Text style={styles.title}>{label}</Text>
      <Pressable onPress={handleClose} hitSlop={12}>
        <Icon name="close" size={22} color={meetingTheme.textMuted} />
      </Pressable>
    </View>
  );

  let body: React.ReactNode;

  if (phase === "awaiting_trainer") {
    body = (
      <>
        {renderHeader("Waiting for coach")}
        <Text style={styles.sub}>
          We sent your request to extend by {request?.minutes ?? minutes} minutes.
          Lesson time keeps running until your Expert accepts.
        </Text>
        <View style={styles.awaitBlock}>
          <ActivityIndicator color={meetingTheme.primary} size="large" />
          <Text style={styles.awaitCountdown}>
            {formatCountdown(expiryCountdown)}
          </Text>
          <Text style={styles.awaitHint}>auto-decline if no response</Text>
        </View>
        <Pressable
          style={styles.meetingGhostBtn}
          onPress={() => cancelRequest("user_cancelled")}
          accessibilityRole="button"
          accessibilityLabel="Cancel request"
        >
          <Text style={styles.meetingGhostBtnText}>Cancel request</Text>
        </Pressable>
      </>
    );
  } else if (phase === "awaiting_payment" || phase === "paying") {
    body = (
      <>
        {renderHeader("Pay to extend")}
        <Text style={styles.sub}>
          Coach approved. Session is paused — finish payment in{" "}
          {formatCountdown(expiryCountdown)}. Wallet is recommended when it covers
          the full amount; otherwise use a saved or new card.
        </Text>
        <View style={styles.timerPausedBanner}>
          <Icon name="pause-circle-outline" size={18} color={meetingTheme.primary} />
          <Text style={styles.timerPausedText}>
            Timer paused — you have {formatCountdown(expiryCountdown)} to pay.
          </Text>
        </View>
        {quote?.appliedDiscountSource === "plan" ? (
          <Text style={styles.planDiscountHint}>
            Your Locker plan includes a session extension discount (best price
            applied automatically).
          </Text>
        ) : null}
        <View style={styles.promoBlock}>
          <Text style={styles.promoLabel}>Promo code</Text>
          <View style={styles.promoRow}>
            <TextInput
              style={styles.promoInput}
              value={couponCode}
              autoCapitalize="characters"
              editable={!promoApplied && !promoValidating}
              placeholder="ENTER CODE"
              placeholderTextColor={meetingTheme.placeholderOnDark}
              onChangeText={(t) => {
                setCouponCode(t.toUpperCase());
                if (promoError) setPromoError(null);
              }}
            />
            {promoApplied ? (
              <Pressable
                style={styles.promoBtn}
                onPress={() => {
                  setCouponCode("");
                  setPromoApplied(false);
                  setPromoError(null);
                }}
              >
                <Text style={styles.promoBtnText}>Remove</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.promoBtn, promoValidating && styles.promoBtnDisabled]}
                disabled={promoValidating || !couponCode.trim()}
                onPress={() => void applyPromo()}
              >
                <Text style={styles.promoBtnText}>
                  {promoValidating ? "…" : "Apply"}
                </Text>
              </Pressable>
            )}
          </View>
          {promoError ? <Text style={styles.error}>{promoError}</Text> : null}
        </View>
        <PricingBreakdownSummary
          sessionSubtotal={Number(request?.amount ?? quote?.amount ?? 0)}
          pricingQuote={quote?.pricingQuote ?? null}
          chargeTotal={extensionChargeTotal}
          walletPortionDollars={canPayExtensionMixed ? mixedSplit.walletPortion : undefined}
        />
        {request && extensionChargeTotal > 0 ? (
          <View style={styles.payRow}>
            <Pressable
              style={[styles.payChip, paymentMethod === "wallet" && styles.payChipActive]}
              onPress={() => setPaymentMethod("wallet")}
            >
              <Text
                style={[
                  styles.payChipText,
                  paymentMethod === "wallet" && styles.payChipTextActive,
                ]}
              >
                Wallet{wallet.canPayWithWallet ? " · Recommended" : ""}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.payChip, paymentMethod === "card" && styles.payChipActive]}
              onPress={() => setPaymentMethod("card")}
            >
              <Text
                style={[
                  styles.payChipText,
                  paymentMethod === "card" && styles.payChipTextActive,
                ]}
              >
                Card{!wallet.canPayWithWallet ? " · Recommended" : ""}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {paymentMethod === "card" && extensionChargeTotal > 0 ? (
          <SavedCardHint label={savedCard.label} loading={savedCard.isLoading} />
        ) : null}
        {paymentMethod === "wallet" && wallet.walletPayEnabled && extensionChargeTotal > 0 ? (
          <>
            {wallet.needsPinSetup ? (
              <WalletPinSetupBanner onSetupPin={navigateToWalletSecurity} />
            ) : wallet.needsPin && !pinSessionToken ? (
              <TextInput
                style={styles.pinInput}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="6-digit wallet PIN"
                placeholderTextColor={meetingTheme.placeholderOnDark}
                value={pin}
                onChangeText={setPin}
              />
            ) : null}
            <Text style={styles.walletHint}>
              Spendable balance: ${wallet.available.toFixed(2)}
            </Text>
            {!wallet.canPayWithWallet && wallet.shortfall > 0 && !canPayExtensionMixed ? (
              <View style={styles.shortfallRow}>
                <Text style={styles.shortfallText}>
                  Need ${wallet.shortfall.toFixed(2)} more for wallet pay.
                </Text>
                {onAddFunds ? (
                  <Pressable onPress={() => onAddFunds(wallet.shortfall)}>
                    <Text style={styles.addFundsLink}>Add funds</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : canPayExtensionMixed ? (
              <Text style={styles.walletHint}>
                Pay ${mixedSplit.walletPortion.toFixed(2)} from wallet + $
                {mixedSplit.cardPortion.toFixed(2)} from card.
              </Text>
            ) : null}
          </>
        ) : null}
        {message ? (
          <View style={styles.recoveryBanner}>
            <Text style={styles.error}>{message}</Text>
            {phase === "awaiting_payment" ? (
              <Pressable
                style={styles.meetingSecondaryBtn}
                onPress={() => void handleRetryPayment()}
                accessibilityRole="button"
                accessibilityLabel="Try again"
              >
                <Text style={styles.meetingSecondaryBtnText}>Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <Pressable
          style={[
            styles.meetingPrimaryBtn,
            payDisabled && styles.meetingPrimaryBtnDisabled,
          ]}
          onPress={() => void handlePay()}
          disabled={payDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: payDisabled }}
        >
          <Text style={styles.meetingPrimaryBtnText}>
            {phase === "paying"
              ? "Processing…"
              : canPayExtensionMixed && paymentMethod === "wallet"
                ? `Pay $${mixedSplit.walletPortion.toFixed(2)} wallet + $${mixedSplit.cardPortion.toFixed(2)} card`
                : `Pay $${extensionChargeTotal.toFixed(2)}`}
          </Text>
        </Pressable>
        <Pressable
          style={styles.meetingGhostBtn}
          onPress={() => cancelRequest("user_cancelled_payment")}
          accessibilityRole="button"
          accessibilityLabel="Cancel extension"
        >
          <Text style={styles.meetingGhostBtnText}>Cancel extension</Text>
        </Pressable>
      </>
    );
  } else if (phase === "applied") {
    body = (
      <>
        {renderHeader("Lesson extended")}
        <Text style={styles.sub}>
          Time has been added to your lesson. You can keep going.
        </Text>
      </>
    );
  } else {
    /** Request view: shown for idle / error / terminal-but-fresh phases. */
    const terminalMessage =
      phase === "rejected"
        ? "Coach declined this extension."
        : phase === "expired"
        ? "No response in time, but you can try again."
        : phase === "cancelled"
        ? "Previous request cancelled."
        : null;

    body = (
      <>
        {renderHeader("Extend this lesson")}
        <Text style={styles.sub}>
          {inExtendWindow
            ? "Extension time is added to this session. Lesson time keeps running until your Expert accepts. After they accept you have 60 seconds to pay."
            : "You can extend when 10 minutes or less remain on the lesson."}
        </Text>

        {terminalMessage ? (
          <Text style={styles.notice}>{terminalMessage}</Text>
        ) : null}

        <View style={styles.chipRow}>
          {durationChoices.map((opt) => (
            <Pressable
              key={opt}
              style={[styles.chip, minutes === opt && styles.chipActive]}
              onPress={() => setMinutes(opt)}
            >
              <Text
                style={[styles.chipText, minutes === opt && styles.chipTextActive]}
              >
                +{opt}m
              </Text>
            </Pressable>
          ))}
        </View>

        {optionsLoading ? (
          <ActivityIndicator color={meetingTheme.primary} style={{ marginVertical: space.xs }} />
        ) : options?.minutesUntilSlotEnd != null && options.minutesUntilSlotEnd > 0 ? (
          <Text style={styles.notice}>
            Coach availability ends in {options.minutesUntilSlotEnd} min
            {options.maxMinutes ? ` (max +${options.maxMinutes}m)` : ""}.
          </Text>
        ) : null}

        {quoteLoading && !quote?.allowed ? (
          <ActivityIndicator
            color={meetingTheme.primary}
            style={{ marginVertical: space.md }}
          />
        ) : quoteError && !quote?.allowed ? (
          <Text style={styles.error}>{quoteError}</Text>
        ) : quote?.allowed ? (
          <PricingBreakdownSummary
            sessionSubtotal={quote.amount}
            pricingQuote={quote.pricingQuote ?? null}
            chargeTotal={chargeTotalDollars(quote.pricingQuote) ?? quote.amount}
          />
        ) : null}

        {message ? <Text style={styles.error}>{message}</Text> : null}

        {(() => {
          const askDisabled =
            !inExtendWindow ||
            phase === "requesting" ||
            (quoteLoading && !quote?.allowed) ||
            (optionsLoading && options == null) ||
            (options != null && !options.allowed) ||
            (!!quoteError && !quote?.allowed);
          return (
            <Pressable
              style={[
                styles.meetingPrimaryBtn,
                askDisabled && styles.meetingPrimaryBtnDisabled,
              ]}
              onPress={handleRequest}
              disabled={askDisabled}
              accessibilityRole="button"
              accessibilityState={{ disabled: askDisabled }}
            >
              <Text style={styles.meetingPrimaryBtnText}>
                {phase === "requesting"
                  ? "Asking coach…"
                  : `Ask coach to add ${minutes} min`}
              </Text>
            </Pressable>
          );
        })()}
      </>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <View style={[styles.backdrop, { paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.sheet}>{body}</View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: meetingTheme.scrim,
  },
  sheet: {
    backgroundColor: meetingTheme.modalSurface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  title: { ...typography.titleSm, color: meetingTheme.text, flex: 1 },
  sub: { ...typography.bodySm, color: meetingTheme.textMuted, lineHeight: 20 },
  timerPausedBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: space.sm,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.chipBg,
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  timerPausedText: {
    ...typography.bodySm,
    color: meetingTheme.text,
    flex: 1,
    lineHeight: 20,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: space.sm },
  chip: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
    backgroundColor: meetingTheme.buttonSecondary,
  },
  chipActive: {
    backgroundColor: meetingTheme.primary,
    borderColor: meetingTheme.primary,
    shadowColor: meetingTheme.white,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  chipText: { ...typography.label, color: meetingTheme.textSecondary },
  chipTextActive: { color: meetingTheme.textOnPrimary },
  price: { ...typography.titleMd, color: meetingTheme.primary, textAlign: "center" },
  error: { ...typography.bodySm, color: meetingTheme.danger, textAlign: "center" },
  notice: { ...typography.bodySm, color: meetingTheme.textMuted, textAlign: "center" },
  awaitBlock: { alignItems: "center", gap: 6, marginVertical: space.md },
  awaitCountdown: { ...typography.titleMd, color: meetingTheme.text },
  awaitHint: { ...typography.label, color: meetingTheme.textMuted },
  priceBlock: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: space.sm,
  },
  priceLabel: { ...typography.label, color: meetingTheme.textMuted },
  priceValue: { ...typography.titleMd, color: meetingTheme.primary },
  payRow: { flexDirection: "row", gap: 8, marginVertical: space.sm },
  payChip: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
    backgroundColor: meetingTheme.buttonSecondary,
    alignItems: "center",
  },
  payChipActive: {
    backgroundColor: meetingTheme.primary,
    borderColor: meetingTheme.primary,
    shadowColor: meetingTheme.white,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  payChipText: { ...typography.label, color: meetingTheme.textSecondary },
  payChipTextActive: { color: meetingTheme.textOnPrimary },
  planDiscountHint: {
    ...typography.bodySm,
    color: meetingTheme.success ?? "#15803d",
    fontWeight: "600",
  },
  promoBlock: { gap: 6, marginVertical: space.xs },
  promoLabel: { ...typography.label, color: meetingTheme.textMuted },
  promoRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  promoInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: meetingTheme.inputBorderOnDark,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...typography.bodySm,
    color: meetingTheme.text,
    backgroundColor: meetingTheme.surfaceElevated,
  },
  promoBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.primary,
  },
  promoBtnDisabled: { opacity: 0.5 },
  promoBtnText: { ...typography.label, color: meetingTheme.textOnPrimary },
  pinInput: {
    borderWidth: 1,
    borderColor: meetingTheme.inputBorderOnDark,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: space.xs,
    color: meetingTheme.text,
    backgroundColor: meetingTheme.surfaceElevated,
  },
  walletHint: { ...typography.caption, color: meetingTheme.textMuted },
  shortfallRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  shortfallText: { ...typography.caption, color: meetingTheme.danger },
  addFundsLink: { ...typography.caption, color: meetingTheme.primary, fontWeight: "700" },
  recoveryBanner: {
    gap: space.sm,
    marginTop: space.xs,
    padding: space.sm,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.overlaySoft,
    borderWidth: 1,
    borderColor: meetingTheme.dangerMuted,
  },
  meetingPrimaryBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: meetingTheme.actionBlue,
  },
  meetingPrimaryBtnDisabled: {
    opacity: 0.55,
  },
  meetingPrimaryBtnText: {
    ...typography.button,
    color: meetingTheme.white,
    textAlign: "center",
  },
  meetingGhostBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: meetingTheme.controlBorder,
  },
  meetingGhostBtnText: {
    ...typography.button,
    color: meetingTheme.text,
    textAlign: "center",
  },
  meetingSecondaryBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: meetingTheme.buttonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.controlBorder,
  },
  meetingSecondaryBtnText: {
    ...typography.button,
    color: meetingTheme.text,
    textAlign: "center",
  },
});
