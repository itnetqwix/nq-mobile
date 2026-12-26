import { typography } from "../../../theme";
import { useStripe } from "@stripe/stripe-react-native";
import { isStripePublishableKeyConfigured, STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../../config/env";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { stableIdempotencyKey } from "../../../lib/idempotency";
import { createPaymentIntent } from "../../payments/createPaymentIntentApi";
import { stashPendingPayment, clearPendingPayment } from "../../../lib/pendingPaymentGuard";
import { requireOnlineForMoney } from "../../../lib/network/requireOnlineForMoney";
import { useNetworkOnline } from "../../../lib/networkStatusStore";
import {
  parseCreatePaymentIntentResponse,
  resolvePaymentIntentBookingType,
} from "../../../lib/payments/parseCreatePaymentIntentResponse";
import { radii, space, useStaticStyles, useThemeColors } from "../../../theme";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import { getTrainerCategories, getTrainerName } from "../../bookexpert/lib/trainerUtils";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchSessionPricingQuote } from "../../payments/fetchSessionPricingQuote";
import { resolveTraineeBillingAddress } from "../../payments/resolveTraineeBillingAddress";
import { useWalletPaymentOption } from "../../wallet/hooks/useWalletPaymentOption";
import { computeWalletPaymentOption } from "../../wallet/hooks/walletPaymentOptionLogic";
import { WalletPayMethodPicker, type CheckoutPayMethod } from "../../wallet/components/WalletPayMethodPicker";
import { WalletPinSetupBanner } from "../../wallet/components/WalletPinSetupBanner";
import { resolveWalletPinSessionForPayment } from "../../wallet/security/walletPinPaymentFlow";
import { navigateToWalletSecurity } from "../../../navigation/navigationRef";
import { INSTANT_LESSON_DURATIONS } from "../../instant-lesson/booking-wizard/constants";
import { useSharedStepStyles } from "./sharedStepStyles";
import { PlatformPayButtonRow } from "../../../components/payments/PlatformPayButtonRow";
import { SavedCardHint } from "../../../components/payments/SavedCardHint";
import { LoadingSuccessLabel } from "../../../lib/motion/LoadingSuccessLabel";
import { haptics } from "../../../lib/haptics";
import { useActiveCurrency, useCurrencyFormatter } from "../../../lib/intl";
import { useDefaultSavedCard } from "../../wallet/hooks/useDefaultSavedCard";

import { PricingBreakdownSummary } from "../../payments/PricingBreakdownSummary";
import { CancellationPolicyNote } from "../../sessions/components/SessionCancellationInfo";
import type { PricingQuote } from "../../payments/pricingTypes";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { Icon } from "@/components/ui";
import {
  checkoutCtaPhaseLabel,
  resolveCheckoutCtaPhase,
  resolveMixedPortions,
  resolveWizardPayableAmount,
  shouldSkipPaymentIntent,
} from "../../payments/wizardPaymentLogic";

export type PaymentCompletePayload = {
  paymentIntentId: string | null;
  chargingPrice: number;
  paymentMethod?: "wallet" | "card" | "mixed";
  walletAmount?: number;
  pinSessionToken?: string;
  quoteId?: string;
  pricingQuote?: PricingQuote | null;
};

export type PromoResultShape = {
  valid: boolean;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
  sponsor_type?: "platform" | "trainer";
};

type Props = {
  trainer: Record<string, unknown> | null;
  durationMinutes: number;
  expectedPrice: number;
  promoResult: PromoResultShape | null;
  couponCode: string;
  userStripeId: string;
  bookingType?: "instant" | "scheduled";
  durationLabel?: string;
  /** Date and time of a scheduled lesson, shown before the user pays. */
  whenLabel?: string;
  payableAmount?: number;
  promoDiscountAmount?: number;
  promoSponsorType?: "platform" | "trainer";
  promoLabel?: string;
  onPaymentComplete: (payload: PaymentCompletePayload) => void;
  /** Called after pay succeeds — instant lesson submits the booking here (no separate confirm step). */
  onPayAndConfirm?: (payload: PaymentCompletePayload) => void;
  onNext: () => void;
  onAddFunds?: (shortfallDollars: number) => void;
  onSetupPin?: () => void;
  /** True while the booking request is being sent after payment. */
  confirming?: boolean;
};

export function WizardStepPayment({
  trainer,
  durationMinutes,
  expectedPrice,
  promoResult,
  couponCode,
  userStripeId,
  bookingType = "instant",
  durationLabel,
  whenLabel,
  payableAmount: payableAmountProp,
  promoDiscountAmount = 0,
  promoSponsorType,
  promoLabel,
  onPaymentComplete,
  onPayAndConfirm,
  onNext,
  onAddFunds,
  onSetupPin,
  confirming = false,
}: Props) {
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  const styles = usePaymentStyles();
  const { user } = useAuth();
  const billing = useMemo(
    () => resolveTraineeBillingAddress(user as Record<string, unknown> | null),
    [user]
  );
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const fmt = useCurrencyFormatter();
  /** Server-side payment intent is denominated in this currency; trainee
   *  locale picks the symbol if the server didn't return one explicitly. */
  const activeCurrency = useActiveCurrency();
  const online = useNetworkOnline();
  const [loading, setLoading] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [paySuccess, setPaySuccess] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const showPayError = useCallback((message: string) => {
    haptics.error();
    setPayError(message);
  }, []);
  const [paymentReady, setPaymentReady] = useState(false);
  const [payMethod, setPayMethod] = useState<CheckoutPayMethod>("card");
  const [pin, setPin] = useState("");
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [priceInfo, setPriceInfo] = useState<{
    amount: number;
    skip: boolean;
    clientSecret?: string;
    paymentIntentId?: string;
    quoteId?: string;
  } | null>(null);
  const [pricingQuote, setPricingQuote] = useState<PricingQuote | null>(null);
  const [walletPricingQuote, setWalletPricingQuote] = useState<PricingQuote | null>(null);
  /** Ignore stale createIntent / initPaymentSheet results when deps bounce (wallet mix). */
  const setupGenRef = React.useRef(0);

  const hourlyRate = Number(
    (trainer as any)?.extraInfo?.hourly_rate ??
      (trainer as any)?.userInfo?.extraInfo?.hourly_rate ??
      0
  );
  const payableAmount = useMemo(
    () =>
      resolveWizardPayableAmount({
        payableAmountProp,
        promoValid: promoResult?.valid,
        promoFinalAmount: promoResult?.final_amount,
        expectedPrice,
      }),
    [payableAmountProp, promoResult, expectedPrice]
  );

  const wallet = useWalletPaymentOption(payableAmount, true, billing.country);

  const totalToCharge =
    chargeTotalDollars(wallet.canPayWithWallet ? walletPricingQuote ?? pricingQuote : pricingQuote) ??
    (priceInfo?.amount ?? payableAmount);
  const mixedSplit = useMemo(
    () => resolveMixedPortions(totalToCharge, wallet.available),
    [totalToCharge, wallet.available]
  );
  const savedCard = useDefaultSavedCard(payableAmount > 0);
  const canPayMixed = wallet.walletPayEnabled && mixedSplit.canPayMixed;
  const lengthLabel =
    durationLabel ??
    INSTANT_LESSON_DURATIONS.find((d) => d.minutes === durationMinutes)?.label ??
    `${durationMinutes} min`;
  const trainerName = useMemo(() => getTrainerName(trainer), [trainer]);
  const trainerCategory = useMemo(
    () => getTrainerCategories(trainer).slice(0, 2).join(" • "),
    [trainer]
  );

  const setupCardPayment = useCallback(
    async (
      amountDollars: number,
      options?: { chargePortionCents?: number }
    ): Promise<{
      clientSecret?: string;
      paymentIntentId?: string;
      skip?: boolean;
      quoteId?: string;
    } | null> => {
      const gen = ++setupGenRef.current;
      const isStale = () => gen !== setupGenRef.current;

      if (shouldSkipPaymentIntent(payableAmount, expectedPrice) || amountDollars <= 0) {
        if (isStale()) return null;
        setPriceInfo({ amount: 0, skip: true });
        setPaymentReady(true);
        setSetupError(null);
        setLoading(false);
        return { skip: true };
      }
      if (!isStripePublishableKeyConfigured()) {
        if (isStale()) return null;
        setSetupError(
          __DEV__
            ? "Card payments are not configured. Set EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY."
            : "Payments are temporarily unavailable. Please try again later."
        );
        setPaymentReady(false);
        setLoading(false);
        return null;
      }
      setLoading(true);
      setSetupError(null);
      setPaymentReady(false);
      try {
        const trainerId = String((trainer as any)?._id ?? (trainer as any)?.userInfo?._id ?? "");
        const quote = await fetchSessionPricingQuote({
          productType: bookingType === "instant" ? "instant_lesson" : "session_booking",
          sessionSubtotalCents: Math.round(expectedPrice * 100),
          trainerId,
          promoDiscountCents: Math.round(promoDiscountAmount * 100),
          promoSponsorType,
          user: user as Record<string, unknown>,
          paymentMethodHint: "card_domestic_us",
        });
        if (isStale()) return null;
        setPricingQuote(quote);

        const res = await createPaymentIntent(
          {
            amount: amountDollars,
            couponCode: quote?.quoteId ? undefined : couponCode.trim().toLowerCase() || undefined,
            _bookingType: resolvePaymentIntentBookingType(bookingType),
            trainer_id: trainerId,
            quoteId: quote?.quoteId,
            billingAddress: billing,
            ...(options?.chargePortionCents != null
              ? { chargePortionCents: options.chargePortionCents }
              : {}),
          },
          stableIdempotencyKey(
            "create-pi",
            bookingType,
            trainerId,
            options?.chargePortionCents ?? quote?.chargeTotalCents ?? Math.round(amountDollars * 100)
          )
        );
        if (isStale()) return null;
        const parsed = parseCreatePaymentIntentResponse(res);
        if (parsed.skip) {
          setPriceInfo({ amount: 0, skip: true, quoteId: quote?.quoteId });
          setPaymentReady(true);
          setSetupError(null);
          return { skip: true, quoteId: quote?.quoteId };
        }
        const clientSecret = parsed.client_secret;
        if (!clientSecret) {
          throw new Error("Payment could not be started. Please try again.");
        }
        const paymentIntentId =
          parsed.id || clientSecret.split("_secret_")[0] || undefined;
        setPriceInfo({
          amount: amountDollars,
          skip: false,
          clientSecret,
          paymentIntentId,
          quoteId: quote?.quoteId,
        });

        const { error } = await initPaymentSheet({
          paymentIntentClientSecret: clientSecret,
          merchantDisplayName: "NetQwix",
          applePay:
            Platform.OS === "ios" && !!STRIPE_APPLE_MERCHANT_IDENTIFIER
              ? { merchantCountryCode: "US" }
              : undefined,
          googlePay:
            Platform.OS === "android"
              ? { merchantCountryCode: "US", testEnv: __DEV__ }
              : undefined,
        });
        if (isStale()) return null;
        if (error) {
          throw new Error(error.message || "Could not open card checkout.");
        }
        setPaymentReady(true);
        setSetupError(null);
        return { clientSecret, paymentIntentId, quoteId: quote?.quoteId };
      } catch (e: unknown) {
        if (isStale()) return null;
        const message = getApiErrorMessage(e, "Could not set up payment.");
        if (__DEV__) {
          console.warn("[WizardStepPayment] setup failed", message, e);
        }
        setSetupError(message);
        setPaymentReady(false);
        return null;
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [
      payableAmount,
      expectedPrice,
      couponCode,
      initPaymentSheet,
      bookingType,
      billing.country,
      billing.state,
      user,
      trainer,
      promoDiscountAmount,
      promoSponsorType,
    ]
  );

  useEffect(() => {
    if (payableAmount <= 0) return;
    let cancelled = false;
    const trainerId = String((trainer as any)?._id ?? (trainer as any)?.userInfo?._id ?? "");
    void fetchSessionPricingQuote({
      productType: bookingType === "instant" ? "instant_lesson" : "session_booking",
      sessionSubtotalCents: Math.round(expectedPrice * 100),
      trainerId,
      promoDiscountCents: Math.round(promoDiscountAmount * 100),
      promoSponsorType,
      user: user as Record<string, unknown>,
      paymentMethodHint: "wallet_us",
    }).then((quote) => {
      if (!cancelled) setWalletPricingQuote(quote);
    });
    return () => {
      cancelled = true;
    };
  }, [
    payableAmount,
    expectedPrice,
    promoDiscountAmount,
    promoSponsorType,
    bookingType,
    trainer,
    user,
  ]);

  const bootstrapPayment = useCallback(() => {
    const chargeBase = payableAmount > 0 ? payableAmount : expectedPrice;
    void setupCardPayment(chargeBase);
  }, [setupCardPayment, payableAmount, expectedPrice]);

  // Bootstrap once per checkout identity (wallet balance snapshot inside setup).
  const trainerIdKey = String((trainer as any)?._id ?? (trainer as any)?.userInfo?._id ?? "");
  const bootstrapKey = `${bookingType}|${trainerIdKey}|${payableAmount}|${expectedPrice}|${couponCode}|${promoDiscountAmount}`;
  useEffect(() => {
    bootstrapPayment();
    return () => {
      // Invalidate in-flight setup when leaving / key changes.
      setupGenRef.current += 1;
    };
  }, [bootstrapKey]);

  useEffect(() => setPayError(null), [payMethod]);

  useEffect(() => {
    if (!wallet.walletPayEnabled || payableAmount <= 0) {
      setPayMethod("card");
      return;
    }
    if (wallet.canPayWithWallet) setPayMethod("wallet");
    else setPayMethod("card");
  }, [wallet.walletPayEnabled, wallet.canPayWithWallet, payableAmount]);

  useEffect(() => {
    if (wallet.storedPinToken && !pinSessionToken) {
      setPinSessionToken(wallet.storedPinToken);
    }
  }, [wallet.storedPinToken, pinSessionToken]);

  const completePayment = useCallback(
    async (payload: PaymentCompletePayload) => {
      setPaySuccess(true);
      haptics.success();
      await new Promise((resolve) => setTimeout(resolve, 420));
      onPaymentComplete(payload);
      if (onPayAndConfirm) {
        onPayAndConfirm(payload);
      } else {
        onNext();
      }
    },
    [onPaymentComplete, onNext, onPayAndConfirm]
  );

  const handleWalletPay = useCallback(async () => {
    if (!requireOnlineForMoney()) return;
    setPayError(null);
    setPaying(true);
    try {
      await wallet.refetchBalance();
      const gate = await resolveWalletPinSessionForPayment(
        wallet,
        pin,
        pinSessionToken ?? wallet.storedPinToken ?? undefined,
        { onSetupPin: onSetupPin ?? navigateToWalletSecurity }
      );
      if (!gate.ok) return;
      const token = gate.token;
      if (token && token !== pinSessionToken) {
        setPinSessionToken(token);
        setPin("");
      }
      await completePayment({
        paymentIntentId: null,
        chargingPrice: totalToCharge,
        paymentMethod: "wallet",
        pinSessionToken: token,
        quoteId: walletPricingQuote?.quoteId ?? pricingQuote?.quoteId ?? priceInfo?.quoteId,
        pricingQuote: walletPricingQuote ?? pricingQuote,
      });
    } catch (e: unknown) {
      showPayError(getApiErrorMessage(e, "Could not verify PIN."));
    } finally {
      setPaying(false);
    }
  }, [
    wallet,
    pin,
    pinSessionToken,
    onSetupPin,
    completePayment,
    totalToCharge,
    pricingQuote,
    walletPricingQuote,
    priceInfo,
  ]);

  const handleMixedPay = useCallback(async () => {
    if (!requireOnlineForMoney()) return;
    setPayError(null);
    setPaying(true);
    try {
      await wallet.refetchBalance();
      const mixedPinWallet = {
        ...wallet,
        ...computeWalletPaymentOption({
          priceDollars: totalToCharge,
          availableDollars: wallet.available,
          walletPayEnabled: wallet.walletPayEnabled,
          pinSet: wallet.pinSet,
          pinCheckDollars: mixedSplit.walletPortion,
        }),
      };
      const gate = await resolveWalletPinSessionForPayment(
        mixedPinWallet,
        pin,
        pinSessionToken ?? wallet.storedPinToken ?? undefined,
        { onSetupPin: onSetupPin ?? navigateToWalletSecurity }
      );
      if (!gate.ok) return;
      const token = gate.token;
      if (token && token !== pinSessionToken) {
        setPinSessionToken(token);
        setPin("");
      }
      setPaymentReady(false);
      const cardQuote = pricingQuote ?? walletPricingQuote;
      const cardChargePortionCents =
        cardQuote && totalToCharge > 0
          ? Math.max(
              1,
              Math.round(
                cardQuote.chargeTotalCents * (mixedSplit.cardPortion / totalToCharge)
              )
            )
          : Math.round(mixedSplit.cardPortion * 100);
      const setup = await setupCardPayment(mixedSplit.cardPortion, {
        chargePortionCents: cardChargePortionCents,
      });
      if (!setup) return;
      if (setup.skip) {
        await completePayment({
          paymentIntentId: null,
          chargingPrice: totalToCharge,
          paymentMethod: "mixed",
          walletAmount: mixedSplit.walletPortion,
          pinSessionToken: token,
          quoteId: setup.quoteId ?? pricingQuote?.quoteId,
          pricingQuote,
        });
        return;
      }
      void stashPendingPayment(bookingType);
      const { error } = await presentPaymentSheet();
      if (error) {
        void clearPendingPayment(bookingType);
        if (error.code !== "Canceled") showPayError(error.message);
        return;
      }
      const intentId = setup.paymentIntentId ?? setup.clientSecret?.split("_secret_")[0] ?? null;
      await completePayment({
        paymentIntentId: intentId,
        chargingPrice: totalToCharge,
        paymentMethod: "mixed",
        walletAmount: mixedSplit.walletPortion,
        pinSessionToken: token,
        quoteId: setup.quoteId ?? pricingQuote?.quoteId,
        pricingQuote,
      });
    } catch (e: unknown) {
      showPayError(getApiErrorMessage(e, "Could not complete mixed payment."));
    } finally {
      setPaying(false);
    }
  }, [
    wallet,
    pin,
    pinSessionToken,
    onSetupPin,
    mixedSplit,
    setupCardPayment,
    presentPaymentSheet,
    completePayment,
    totalToCharge,
    pricingQuote,
    bookingType,
  ]);

  const handlePay = useCallback(async () => {
    if (!requireOnlineForMoney()) return;
    if (priceInfo?.skip || payableAmount <= 0) {
      await completePayment({ paymentIntentId: null, chargingPrice: 0 });
      return;
    }
    setPayError(null);
    setPaying(true);
    try {
      void stashPendingPayment(bookingType);
      const { error } = await presentPaymentSheet();
      if (error) {
        void clearPendingPayment(bookingType);
        if (error.code !== "Canceled") showPayError(error.message);
        return;
      }
      const intentId =
        priceInfo?.paymentIntentId ?? priceInfo?.clientSecret?.split("_secret_")[0] ?? null;
      await completePayment({
        paymentIntentId: intentId,
        chargingPrice: totalToCharge,
        paymentMethod: "card",
        quoteId: pricingQuote?.quoteId ?? priceInfo?.quoteId,
        pricingQuote,
      });
    } finally {
      setPaying(false);
    }
  }, [priceInfo, presentPaymentSheet, completePayment, totalToCharge, pricingQuote, payableAmount, bookingType]);

  const isFree = payableAmount <= 0 || priceInfo?.skip === true;
  const activePricingQuote = wallet.canPayWithWallet
    ? walletPricingQuote ?? pricingQuote
    : pricingQuote;
  const quoteLoading =
    payableAmount > 0 && !isFree && !activePricingQuote && (loading || !pricingQuote);

  const payWithWallet = payMethod === "wallet" && wallet.canPayWithWallet;
  const showPinInput =
    (payWithWallet || canPayMixed) &&
    wallet.needsPin &&
    !pinSessionToken &&
    !wallet.needsPinSetup;
  const primaryDisabled =
    paying ||
    paySuccess ||
    confirming ||
    !online ||
    (payWithWallet
      ? wallet.needsPinSetup
      : !isFree && !paymentReady);

  const handlePrimaryPay = payWithWallet ? handleWalletPay : handlePay;
  // A card set-up failure does not touch a wallet that covers the whole price (needs a quote,
  // so the amount on the button includes fees).
  const cardFailedWalletOk = !!setupError && wallet.canPayWithWallet && !!activePricingQuote;
  const showPickers = !loading && (!setupError || cardFailedWalletOk);
  const showPayControls = !loading && (!setupError || (cardFailedWalletOk && payWithWallet));

  const instantCheckout = bookingType === "instant" && !!onPayAndConfirm;
  const primaryCtaLabel = isFree
    ? instantCheckout
      ? "Send request to coach"
      : "Continue (free)"
    : payWithWallet
      ? instantCheckout
        ? `Pay ${fmt(totalToCharge, { currency: activeCurrency })} & send request`
        : `Pay ${fmt(totalToCharge, { currency: activeCurrency })} with wallet`
      : instantCheckout
        ? `Pay ${fmt(totalToCharge, { currency: activeCurrency })} & send request`
        : `Pay ${fmt(totalToCharge, { currency: activeCurrency })} with card`;

  const checkoutPhase = resolveCheckoutCtaPhase({ paying, paySuccess, confirming });
  const checkoutPhaseLabel = checkoutCtaPhaseLabel(checkoutPhase, {
    isFree,
    idleLabel: primaryCtaLabel,
  });
  const checkoutBusy = checkoutPhase !== "idle";

  return (
    <View testID="wizard-step-payment" style={sharedStepStyles.card}>
      {trainer ? (
        <View style={styles.trainerRow}>
          <ProfileAvatar user={trainer} name={trainerName} size={34} />
          <View style={styles.trainerInfo}>
            <Text style={styles.trainerNameText} numberOfLines={1}>
              {trainerName}
            </Text>
            {!!trainerCategory && (
              <Text style={styles.trainerCategoryText} numberOfLines={1}>
                {trainerCategory}
              </Text>
            )}
          </View>
          <View style={styles.durationBadge}>
            <Text style={styles.durationBadgeText}>{lengthLabel}</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.secureHeader}>
        <View style={styles.secureIconWrap}>
          <Icon name="shield-checkmark-outline" size={18} color={c.brandNavy} />
        </View>
        <View style={styles.secureCopy}>
          <Text style={styles.secureTitle}>Secure payment</Text>
          <Text style={styles.secureSubtitle}>
            Card details are handled by Stripe. NetQwix never stores your full card number.
          </Text>
        </View>
      </View>

      {!online ? (
        <View
          style={styles.offlineBox}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Icon name="cloud-offline-outline" size={20} color={c.danger} />
          <Text style={styles.offlineText}>
            You're offline. Connect to book or pay, we won't charge from a
            cached quote.
          </Text>
        </View>
      ) : null}

      <View style={styles.totalDueRow}>
        <Text style={styles.totalDueLabel}>Total due</Text>
        <Text style={styles.totalDueValue}>
          {fmt(isFree ? 0 : totalToCharge, { currency: activeCurrency })}
        </Text>
      </View>

      <View style={styles.summaryBox}>
        {whenLabel ? (
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>When</Text>
            <Text style={styles.summaryValue}>{whenLabel}</Text>
          </View>
        ) : null}
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Duration</Text>
          <Text style={styles.summaryValue}>{lengthLabel}</Text>
        </View>
        {couponCode.trim() ? (
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>Promo</Text>
            <Text style={[styles.summaryValue, styles.promoApplied]}>{couponCode.trim()}</Text>
          </View>
        ) : null}
      </View>

      {expectedPrice > 0 || payableAmount > 0 ? (
        <PricingBreakdownSummary
          sessionSubtotal={expectedPrice}
          pricingQuote={activePricingQuote}
          chargeTotal={totalToCharge}
          payableAmount={payableAmount}
          currency={activeCurrency}
          promoDiscount={promoDiscountAmount > 0 ? promoDiscountAmount : undefined}
          promoLabel={promoLabel}
          walletPortionDollars={canPayMixed ? mixedSplit.walletPortion : undefined}
          durationMinutes={durationMinutes}
          hourlyRate={hourlyRate}
          quoteLoading={quoteLoading}
        />
      ) : null}

      {bookingType !== "instant" ? (
        <CancellationPolicyNote
          tiers={activePricingQuote?.cancellationPolicy?.tiers}
          grace={activePricingQuote?.cancellationPolicy?.grace}
          style={{ marginHorizontal: 0, marginTop: space.md }}
        />
      ) : null}

      {loading && (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={c.iconPrimary} size="large" />
          <Text style={sharedStepStyles.muted}>Preparing secure checkout…</Text>
        </View>
      )}

      {!loading && setupError ? (
        <View style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Icon name="alert-circle-outline" size={22} color={c.danger} />
          <Text style={styles.errorText}>{setupError}</Text>
          <Pressable
            style={sharedStepStyles.primaryBtn}
            onPress={bootstrapPayment}
            accessibilityRole="button"
            accessibilityLabel="Try again"
          >
            <Text style={sharedStepStyles.primaryBtnText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {showPickers && !isFree ? (
        <WalletPayMethodPicker
          method={payMethod}
          onChange={setPayMethod}
          option={wallet}
          currency={activeCurrency}
          payableAmount={payableAmount}
          walletPayEnabled={wallet.walletPayEnabled}
        />
      ) : null}

      {showPayControls && wallet.needsPinSetup && payWithWallet ? (
        <WalletPinSetupBanner onSetupPin={onSetupPin} />
      ) : null}

      {showPayControls && showPinInput ? (
        <View style={styles.pinBox}>
          <Text style={styles.pinLabel}>Enter wallet PIN</Text>
          <TextInput
            style={styles.pinInput}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder="6-digit PIN"
            value={pin}
            onChangeText={setPin}
            accessibilityLabel="Wallet PIN, 6 digits"
            maxFontSizeMultiplier={1.35}
          />
        </View>
      ) : null}

      {!loading && !setupError && payMethod === "card" && !isFree && !wallet.needsPinSetup ? (
        <SavedCardHint label={savedCard.label} loading={savedCard.isLoading} />
      ) : null}

      {!loading && !setupError && canPayMixed ? (
        <Pressable
          testID="wizard-payment-mixed"
          style={[sharedStepStyles.secondaryBtn, (loading || paying || wallet.needsPinSetup) && sharedStepStyles.btnDisabled]}
          disabled={loading || paying || paySuccess || wallet.needsPinSetup || !online}
          onPress={handleMixedPay}
          accessibilityRole="button"
          accessibilityLabel={`Pay ${fmt(mixedSplit.walletPortion, { currency: activeCurrency })} from wallet and ${fmt(mixedSplit.cardPortion, { currency: activeCurrency })} by card`}
        >
          <Text style={sharedStepStyles.secondaryBtnText}>
            Pay {fmt(mixedSplit.walletPortion, { currency: activeCurrency })} wallet +{" "}
            {fmt(mixedSplit.cardPortion, { currency: activeCurrency })} card
          </Text>
        </Pressable>
      ) : null}

      {!loading && !setupError && wallet.walletPayEnabled && !isFree && !wallet.canPayWithWallet && wallet.shortfall > 0 && !canPayMixed && onAddFunds ? (
        <Pressable
          onPress={() => onAddFunds(wallet.shortfall)}
          style={styles.addFundsLink}
          accessibilityRole="button"
          accessibilityLabel={`Add funds, need ${fmt(wallet.shortfall, { currency: activeCurrency })} more`}
        >
          <Text style={styles.addFundsText}>
            Need {fmt(wallet.shortfall, { currency: activeCurrency })} more: Add funds
          </Text>
        </Pressable>
      ) : null}

      {showPayControls ? (
        <Pressable
          testID={payWithWallet ? "wizard-payment-wallet" : "wizard-payment-primary"}
          style={[sharedStepStyles.primaryBtn, primaryDisabled && sharedStepStyles.btnDisabled]}
          disabled={primaryDisabled}
          onPress={handlePrimaryPay}
          accessibilityRole="button"
          accessibilityLabel={checkoutBusy ? checkoutPhaseLabel : primaryCtaLabel}
          accessibilityState={{ disabled: primaryDisabled, busy: checkoutBusy }}
        >
          {checkoutBusy ? (
            <LoadingSuccessLabel
              loading={checkoutPhase === "paying" || checkoutPhase === "requesting"}
              success={checkoutPhase === "paid"}
              label={checkoutPhaseLabel}
              color={c.brandTextOn}
            >
              <Text style={sharedStepStyles.primaryBtnText}>{primaryCtaLabel}</Text>
            </LoadingSuccessLabel>
          ) : (
            <>
              <Icon
                name={isFree ? "flash" : payWithWallet ? "wallet-outline" : "card-outline"}
                size={18}
                color={c.brandTextOn}
              />
              <Text style={sharedStepStyles.primaryBtnText}>{primaryCtaLabel}</Text>
            </>
          )}
        </Pressable>
      ) : null}

      {payError && showPayControls ? (
        <View style={styles.payErrorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Icon name="alert-circle-outline" size={16} color={c.danger} />
          <Text style={styles.payErrorText}>{payError}</Text>
        </View>
      ) : null}

      {!loading && !setupError && !isFree && payMethod === "card" && priceInfo?.clientSecret && online ? (
        <PlatformPayButtonRow
          clientSecret={priceInfo.clientSecret}
          amount={totalToCharge}
          currency={activeCurrency}
          merchantName="NetQwix"
          onSuccess={async (intentId) => {
            if (!requireOnlineForMoney()) return;
            await completePayment({
              paymentIntentId: intentId || priceInfo?.paymentIntentId || null,
              chargingPrice: totalToCharge,
              paymentMethod: "card",
              quoteId: pricingQuote?.quoteId ?? priceInfo?.quoteId,
              pricingQuote,
            });
          }}
          onError={showPayError}
        />
      ) : null}
    </View>
  );
}

function usePaymentStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      payErrorRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.danger + "12",
        borderWidth: 1,
        borderColor: palette.danger + "40",
      },
      payErrorText: { ...typography.label, flex: 1, color: palette.danger, },
      trainerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingBottom: space.sm,
        marginBottom: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      trainerInfo: { flex: 1, minWidth: 0 },
      trainerNameText: { ...typography.subtitle, color: palette.text },
      trainerCategoryText: { ...typography.caption, color: palette.textMuted, marginTop: 1 },
      durationBadge: {
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
      },
      durationBadgeText: { ...typography.micro, color: palette.textMuted },
      secureHeader: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.brandNavy + "22",
      },
      secureIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandNavy + "18",
      },
      secureCopy: { flex: 1, gap: space.xxs },
      secureTitle: { ...typography.bodyMdStrong, color: palette.text },
      secureSubtitle: { ...typography.micro, color: palette.textMuted, },
      totalDueRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      totalDueLabel: { ...typography.label, color: palette.textMuted },
      totalDueValue: { ...typography.titleSm, color: palette.brandNavy },
      summaryBox: {
        backgroundColor: palette.surfaceMuted,
        borderRadius: radii.md,
        padding: space.md,
        gap: space.sm,
      },
      summaryLine: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.smd,
      },
      summaryKey: {
        ...typography.subtitle,
        color: palette.iconPrimary,
        width: 100,
      },
      summaryValue: { ...typography.bodyMd, flex: 1, color: palette.text },
      bold: { fontWeight: "700" },
      promoApplied: { color: palette.success },
      loadingBox: {
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.lg,
      },
      errorBox: {
        alignItems: "center",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.danger + "44",
      },
      offlineBox: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        padding: space.md,
        marginBottom: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.danger + "44",
      },
      offlineText: {
        ...typography.bodyMd,
        flex: 1,
        color: palette.text,
        },
      errorText: {
        color: palette.text,
        textAlign: "center",
        lineHeight: 20,
      },
      cardBtn: {
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      pinBox: {
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      pinLabel: { ...typography.captionStrong, color: palette.text },
      pinInput: {
        ...typography.titleSm,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        padding: space.md,
        backgroundColor: palette.input,
        color: palette.text,
        textAlign: "center",
        letterSpacing: 4,
        },
      shortfallBox: { marginBottom: space.sm, gap: space.xs },
      addFundsLink: { alignSelf: "flex-start" },
      addFundsText: { color: palette.iconPrimary, fontWeight: "600" },
    })
  );
}
