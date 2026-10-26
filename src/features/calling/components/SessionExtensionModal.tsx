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
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../auth/context/AuthContext";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { resolveTraineeBillingAddress } from "../../payments/resolveTraineeBillingAddress";
import { LightThemeScope, radii, space, typography } from "../../../theme";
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
const OUTSIDE_WINDOW_REASON = "You can extend when 10 minutes or less remain.";
const PRICE_LOAD_ERROR = "Couldn't load the price.";

function pricingHintFor(method: "wallet" | "card") {
  return method === "wallet" ? "wallet_us" : "card_domestic_us";
}

export type ExtensionPickerPrefetch = {
  options: ExtensionOptions | null;
  loadingOptions: boolean;
  loadOptions: (opts?: { force?: boolean }) => Promise<ExtensionOptions | null>;
  getCachedQuote: (minutes: number) => ExtensionQuote | null;
  fetchQuote?: (
    minutes: number,
    opts?: { force?: boolean }
  ) => Promise<ExtensionQuote | null>;
  isQuoteFresh?: (minutes: number) => boolean;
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
  const { height: windowHeight } = useWindowDimensions();
  const { user } = useAuth();

  const [minutes, setMinutes] = useState<number>(defaultMinutes);
  const [quote, setQuote] = useState<ExtensionQuote | null>(null);
  const [options, setOptions] = useState<ExtensionOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<"wallet" | "card">("wallet");
  const [pin, setPin] = useState("");
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [couponCode, setCouponCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoValidating, setPromoValidating] = useState(false);

  /** Server chips when known; static fallback only when options never loaded. */
  const durationChoices = useMemo(() => {
    if (options == null || optionsFailed) return [...FALLBACK_EXTENSION_DURATIONS];
    return options.allowedDurations?.filter((m) => m > 0) ?? [];
  }, [options, optionsFailed]);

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
      if (opts.allowed && opts.allowedDurations?.length) {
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
  const prefetchLoadOptions = extensionPrefetch?.loadOptions;
  const prefetchGetCachedQuote = extensionPrefetch?.getCachedQuote;
  const prefetchFetchQuote = extensionPrefetch?.fetchQuote;
  const prefetchIsQuoteFresh = extensionPrefetch?.isQuoteFresh;

  const isPickPhase =
    phase === "idle" ||
    phase === "error" ||
    phase === "rejected" ||
    phase === "cancelled" ||
    phase === "expired";

  /** Prefetched options paint instantly; newer prefetch results replace them. */
  useEffect(() => {
    if (visible && prefetchOptions) applyExtensionOptions(prefetchOptions);
  }, [visible, prefetchOptions, applyExtensionOptions]);

  /** Revalidate server-driven duration chips when the modal opens (cache-first). */
  const hasPrefetchedOptionsRef = useRef(false);
  hasPrefetchedOptionsRef.current = prefetchOptions != null;
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setOptionsFailed(false);
    setOptionsLoading(!hasPrefetchedOptionsRef.current);

    const load = prefetchLoadOptions
      ? prefetchLoadOptions({ force: reloadKey > 0 })
      : fetchSessionExtensionOptions(sessionId);

    void load
      .then((opts) => {
        if (cancelled) return;
        if (opts) applyExtensionOptions(opts);
        else setOptionsFailed(true);
      })
      .catch(() => {
        if (!cancelled) setOptionsFailed(true);
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, sessionId, reloadKey, prefetchLoadOptions, applyExtensionOptions]);

  /** Refresh the price preview whenever the chip changes (only matters in the
   *  request phase; the server snapshot already carries the locked-in price
   *  during awaiting/paying). */
  useEffect(() => {
    if (!visible || !isPickPhase) return;
    let cancelled = false;

    const applyQuote = (q: ExtensionQuote) => {
      setQuote(q);
      setQuoteError(q.allowed ? null : q.reason ?? "Not available right now.");
    };

    const cached = prefetchGetCachedQuote?.(minutes) ?? null;
    if (cached) applyQuote(cached);
    else {
      setQuote(null);
      setQuoteError(null);
    }
    const force = reloadKey > 0;
    if (cached && !force && prefetchIsQuoteFresh?.(minutes)) {
      setQuoteLoading(false);
      return;
    }

    // Stale cache stays on screen while we revalidate.
    setQuoteLoading(!cached);
    const load: Promise<ExtensionQuote | null> = prefetchFetchQuote
      ? prefetchFetchQuote(minutes, { force: force || cached != null })
      : fetchQuote(minutes);

    load
      .then((q) => {
        if (cancelled) return;
        if (q) applyQuote(q);
        else if (!cached) setQuoteError(PRICE_LOAD_ERROR);
      })
      .catch((e: any) => {
        if (cancelled || cached) return;
        setQuoteError(getApiErrorMessage(e, PRICE_LOAD_ERROR));
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    minutes,
    isPickPhase,
    reloadKey,
    fetchQuote,
    prefetchGetCachedQuote,
    prefetchFetchQuote,
    prefetchIsQuoteFresh,
  ]);

  /** Pay phase: re-quote with promo + payment method so fees match what's charged. */
  useEffect(() => {
    if (!visible) return;
    if (phase !== "awaiting_payment" && phase !== "paying") return;
    const mins = request?.minutes ?? minutes;
    let cancelled = false;
    fetchQuote(mins, appliedCoupon, pricingHintFor(paymentMethod))
      .then((q) => {
        if (!cancelled && q.allowed) setQuote(q);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visible, phase, request?.minutes, minutes, fetchQuote, paymentMethod, appliedCoupon]);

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
            const ok = await cancelRequest("user_dismissed_modal");
            if (ok) {
              onDismiss();
            } else {
              Alert.alert(
                "Couldn't cancel",
                "The request is still open. Check your connection and try again."
              );
            }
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
      const q = await fetchQuote(
        mins,
        appliedCoupon,
        canPayExtensionMixed ? "card_domestic_us" : pricingHintFor(paymentMethod)
      );
      if (q.allowed) setQuote(q);
    } catch {
      /* keep existing quote */
    }
    await handlePay();
  }, [
    request?.minutes,
    minutes,
    fetchQuote,
    appliedCoupon,
    paymentMethod,
    canPayExtensionMixed,
    handlePay,
  ]);

  // Auto-dismiss on terminal success.
  useEffect(() => {
    if (!visible) return;
    if (phase === "applied") {
      const id = setTimeout(() => onDismiss(), 2000);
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
      <Icon name="time-outline" size={22} color={meetingTheme.modalPrimary} />
      <Text style={styles.title}>{label}</Text>
      <Pressable
        onPress={handleClose}
        hitSlop={12}
        // Closing mid-charge would cancel a request whose payment is in flight.
        disabled={phase === "paying"}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Icon
          name="close"
          size={22}
          color={phase === "paying" ? meetingTheme.modalBorder : meetingTheme.modalTextMuted}
        />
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
          <ActivityIndicator color={meetingTheme.modalPrimary} size="large" />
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
          <Icon name="pause-circle-outline" size={18} color={meetingTheme.modalPrimary} />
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
              placeholderTextColor={meetingTheme.modalTextMuted}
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
                placeholderTextColor={meetingTheme.modalTextMuted}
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
          style={[styles.meetingGhostBtn, phase === "paying" && styles.disabledBtn]}
          onPress={() => cancelRequest("user_cancelled_payment")}
          disabled={phase === "paying"}
          accessibilityRole="button"
          accessibilityLabel="Cancel extension"
          accessibilityState={{ disabled: phase === "paying" }}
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

    const optionsBlocked = !optionsFailed && options != null && !options.allowed;
    const waitingForPrice =
      (quoteLoading && !quote) || (optionsLoading && options == null);
    const disabledReason = !inExtendWindow
      ? OUTSIDE_WINDOW_REASON
      : optionsBlocked
        ? options?.reason || "Extension not available right now."
        : !waitingForPrice && quoteError && !quote?.allowed
          ? quoteError
          : null;
    const canRetry =
      optionsFailed || (!quote && !!quoteError && !quoteLoading);
    const askDisabled =
      !inExtendWindow ||
      phase === "requesting" ||
      optionsBlocked ||
      waitingForPrice ||
      !quote?.allowed;

    body = (
      <>
        {renderHeader("Extend this lesson")}
        <Text style={styles.sub}>
          {inExtendWindow
            ? "Extension time is added to this session. Lesson time keeps running until your Expert accepts. After they accept you have 60 seconds to pay."
            : "You can extend when 10 minutes or less remain on the lesson."}
        </Text>

        {terminalMessage ? (
          <View
            style={[styles.statusRow, phase === "rejected" && styles.statusRowDanger]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Icon
              name={phase === "rejected" ? "close-circle-outline" : "alert-circle-outline"}
              size={18}
              color={phase === "rejected" ? meetingTheme.dangerText : meetingTheme.modalTextSecondary}
            />
            <Text
              style={[styles.statusText, phase === "rejected" && styles.statusTextDanger]}
            >
              {terminalMessage}
            </Text>
          </View>
        ) : null}

        {!optionsBlocked ? (
          <View style={styles.chipRow}>
            {durationChoices.map((opt) => (
              <Pressable
                key={opt}
                style={[styles.chip, minutes === opt && styles.chipActive]}
                onPress={() => setMinutes(opt)}
                accessibilityRole="button"
                accessibilityState={{ selected: minutes === opt }}
              >
                <Text
                  style={[styles.chipText, minutes === opt && styles.chipTextActive]}
                >
                  +{opt}m
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {options?.allowed &&
        options.minutesUntilSlotEnd != null &&
        options.minutesUntilSlotEnd > 0 &&
        options.minutesUntilSlotEnd <= 60 ? (
          <Text style={styles.notice}>
            Coach availability ends in {options.minutesUntilSlotEnd} min
            {options.maxMinutes ? ` (max +${options.maxMinutes}m)` : ""}.
          </Text>
        ) : null}

        {quote?.allowed ? (
          <PricingBreakdownSummary
            sessionSubtotal={quote.amount}
            pricingQuote={quote.pricingQuote ?? null}
            chargeTotal={chargeTotalDollars(quote.pricingQuote) ?? quote.amount}
          />
        ) : waitingForPrice && !optionsBlocked && inExtendWindow ? (
          <View
            style={styles.priceSkeleton}
            accessibilityLabel={`Loading price for ${minutes} minutes`}
          >
            <View style={[styles.skeletonBar, { width: "45%" }]} />
            <View style={[styles.skeletonBar, { width: "25%" }]} />
          </View>
        ) : null}

        {disabledReason ? (
          <Text style={optionsBlocked || !inExtendWindow ? styles.notice : styles.error}>
            {disabledReason}
          </Text>
        ) : null}

        {canRetry ? (
          <Pressable
            style={styles.meetingSecondaryBtn}
            onPress={() => setReloadKey((k) => k + 1)}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={styles.meetingSecondaryBtnText}>Try again</Text>
          </Pressable>
        ) : null}

        {message ? <Text style={styles.error}>{message}</Text> : null}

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
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.backdrop, { paddingBottom: insets.bottom + space.md }]}>
          <LightThemeScope>
            {/* The pay step (promo + PIN + chips + buttons) is taller than small screens. */}
            <ScrollView
              style={[styles.sheet, { maxHeight: windowHeight * 0.9 }]}
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              {body}
            </ScrollView>
          </LightThemeScope>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheetContent: { gap: space.sm },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: meetingTheme.modalBackdrop,
  },
  sheet: {
    backgroundColor: meetingTheme.modalSurface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  title: { ...typography.titleSm, color: meetingTheme.modalText, flex: 1 },
  sub: { ...typography.bodySm, color: meetingTheme.modalTextSecondary, lineHeight: 20 },
  timerPausedBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: space.sm,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
  },
  timerPausedText: {
    ...typography.bodySm,
    color: meetingTheme.modalText,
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
    borderColor: meetingTheme.modalBorder,
    backgroundColor: meetingTheme.modalButtonSecondary,
  },
  chipActive: {
    backgroundColor: meetingTheme.modalPrimary,
    borderColor: meetingTheme.modalPrimary,
  },
  chipText: { ...typography.label, color: meetingTheme.modalTextSecondary },
  chipTextActive: { color: meetingTheme.white },
  price: { ...typography.titleMd, color: meetingTheme.modalPrimary, textAlign: "center" },
  priceSkeleton: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: space.sm,
    minHeight: 44,
  },
  skeletonBar: {
    height: 14,
    borderRadius: radii.sm,
    backgroundColor: meetingTheme.modalButtonSecondary,
  },
  error: { ...typography.bodySm, color: meetingTheme.dangerText, textAlign: "center" },
  notice: { ...typography.bodySm, color: meetingTheme.modalTextMuted, textAlign: "center" },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.sm,
    borderRadius: radii.sm,
    backgroundColor: meetingTheme.modalButtonSecondary,
  },
  statusRowDanger: { backgroundColor: meetingTheme.dangerSubtle },
  statusText: { ...typography.bodySm, flex: 1, color: meetingTheme.modalTextSecondary },
  statusTextDanger: { color: meetingTheme.dangerText },
  disabledBtn: { opacity: 0.5 },
  awaitBlock: { alignItems: "center", gap: 6, marginVertical: space.md },
  awaitCountdown: { ...typography.titleMd, color: meetingTheme.modalText },
  awaitHint: { ...typography.label, color: meetingTheme.modalTextMuted },
  priceBlock: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: space.sm,
  },
  priceLabel: { ...typography.label, color: meetingTheme.modalTextMuted },
  priceValue: { ...typography.titleMd, color: meetingTheme.modalPrimary },
  payRow: { flexDirection: "row", gap: 8, marginVertical: space.sm },
  payChip: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    backgroundColor: meetingTheme.modalButtonSecondary,
    alignItems: "center",
  },
  payChipActive: {
    backgroundColor: meetingTheme.modalPrimary,
    borderColor: meetingTheme.modalPrimary,
  },
  payChipText: { ...typography.label, color: meetingTheme.modalTextSecondary },
  payChipTextActive: { color: meetingTheme.white },
  planDiscountHint: {
    ...typography.bodySm,
    color: "#15803d",
    fontWeight: "600",
  },
  promoBlock: { gap: 6, marginVertical: space.xs },
  promoLabel: { ...typography.label, color: meetingTheme.modalTextMuted },
  promoRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  promoInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...typography.bodySm,
    color: meetingTheme.modalText,
    backgroundColor: meetingTheme.modalSurface,
  },
  promoBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.modalPrimary,
  },
  promoBtnDisabled: { opacity: 0.5 },
  promoBtnText: { ...typography.label, color: meetingTheme.white },
  pinInput: {
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: space.xs,
    color: meetingTheme.modalText,
    backgroundColor: meetingTheme.modalSurface,
  },
  walletHint: { ...typography.caption, color: meetingTheme.modalTextMuted },
  shortfallRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  shortfallText: { ...typography.caption, color: meetingTheme.dangerText },
  addFundsLink: { ...typography.caption, color: meetingTheme.modalPrimary, fontWeight: "700" },
  recoveryBanner: {
    gap: space.sm,
    marginTop: space.xs,
    padding: space.sm,
    borderRadius: radii.md,
    backgroundColor: meetingTheme.dangerSubtle,
    borderWidth: 1,
    borderColor: meetingTheme.dangerMuted,
  },
  meetingPrimaryBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: meetingTheme.modalPrimary,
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
    borderColor: meetingTheme.modalBorder,
  },
  meetingGhostBtnText: {
    ...typography.button,
    color: meetingTheme.modalText,
    textAlign: "center",
  },
  meetingSecondaryBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.md,
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
  },
  meetingSecondaryBtnText: {
    ...typography.button,
    color: meetingTheme.modalText,
    textAlign: "center",
  },
});
