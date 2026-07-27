import { Ionicons } from "@expo/vector-icons";
import { useStripe } from "@stripe/stripe-react-native";
import { isStripePublishableKeyConfigured } from "../../../../config/env";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiClient } from "../../../../api/client";
import { API_ROUTES } from "../../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { requireOnlineForMoney } from "../../../../lib/network/requireOnlineForMoney";
import { useNetworkOnline } from "../../../../lib/networkStatusStore";
import {
  parseCreatePaymentIntentResponse,
  resolvePaymentIntentBookingType,
} from "../../../../lib/payments/parseCreatePaymentIntentResponse";
import { radii, space, useStaticStyles, useThemeColors } from "../../../../theme";
import { useAuth } from "../../../auth/context/AuthContext";
import { fetchSessionPricingQuote } from "../../../payments/fetchSessionPricingQuote";
import { resolveTraineeBillingAddress } from "../../../payments/resolveTraineeBillingAddress";
import { useWalletPaymentOption } from "../../../wallet/hooks/useWalletPaymentOption";
import { computeWalletPaymentOption } from "../../../wallet/hooks/walletPaymentOptionLogic";
import { WalletPinSetupBanner } from "../../../wallet/components/WalletPinSetupBanner";
import { resolveWalletPinSessionForPayment } from "../../../wallet/security/walletPinPaymentFlow";
import { navigateToWalletSecurity } from "../../../../navigation/navigationRef";
import { INSTANT_LESSON_DURATIONS } from "../constants";
import { useSharedStepStyles } from "../sharedStepStyles";
import { PlatformPayButtonRow } from "../../../../components/payments/PlatformPayButtonRow";
import { SavedCardHint } from "../../../../components/payments/SavedCardHint";
import { LoadingSuccessLabel } from "../../../../lib/motion/LoadingSuccessLabel";
import { haptics } from "../../../../lib/haptics";
import { useActiveCurrency, useCurrencyFormatter } from "../../../../lib/intl";
import { useDefaultSavedCard } from "../../../wallet/hooks/useDefaultSavedCard";

import { PricingBreakdownSummary } from "../../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../../payments/pricingTypes";
import { chargeTotalDollars } from "../../../payments/pricingTypes";
import {
  resolveMixedPortions,
  resolveWizardPayableAmount,
  shouldSkipPaymentIntent,
} from "../../../payments/wizardPaymentLogic";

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
  payableAmount?: number;
  promoDiscountAmount?: number;
  promoSponsorType?: "platform" | "trainer";
  promoLabel?: string;
  onPaymentComplete: (payload: PaymentCompletePayload) => void;
  onNext: () => void;
  onAddFunds?: (shortfallDollars: number) => void;
  onSetupPin?: () => void;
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
  payableAmount: payableAmountProp,
  promoDiscountAmount = 0,
  promoSponsorType,
  promoLabel,
  onPaymentComplete,
  onNext,
  onAddFunds,
  onSetupPin,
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
  const [paymentReady, setPaymentReady] = useState(false);
  const [pin, setPin] = useState("");
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [priceInfo, setPriceInfo] = useState<{
    amount: number;
    skip: boolean;
    clientSecret?: string;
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
  const trainerStripeId = String(
    (trainer as any)?.stripe_account_id ??
      (trainer as any)?.userInfo?.stripe_account_id ??
      ""
  );
  const commission = String(
    (trainer as any)?.commission ?? (trainer as any)?.userInfo?.commission ?? "0"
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

  const setupCardPayment = useCallback(
    async (
      amountDollars: number
    ): Promise<{ clientSecret?: string; skip?: boolean; quoteId?: string } | null> => {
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
          "Card payments are not configured. Set EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY."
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

        // Snapshot mix at call time — don't re-bind setup to wallet flips.
        const mix = resolveMixedPortions(
          chargeTotalDollars(quote) ?? amountDollars,
          wallet.available
        );
        const isMixedCardLeg = mix.canPayMixed && quote?.chargeTotalCents != null;
        const chargePortionCents = isMixedCardLeg
          ? Math.round(mix.cardPortion * 100)
          : undefined;

        const res = await apiClient.post(API_ROUTES.transaction.createPaymentIntent, {
          amount: amountDollars,
          destination: trainerStripeId || undefined,
          commission,
          couponCode: quote?.quoteId ? undefined : couponCode.trim().toLowerCase() || undefined,
          _bookingType: resolvePaymentIntentBookingType(bookingType),
          trainer_id: trainerId,
          quoteId: quote?.quoteId,
          billingAddress: { country: billing.country, state: billing.state },
          ...(chargePortionCents != null ? { chargePortionCents } : {}),
        });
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
        const chargeTotal =
          chargePortionCents != null
            ? chargePortionCents / 100
            : amountDollars === payableAmount && quote?.chargeTotalCents != null
              ? quote.chargeTotalCents / 100
              : amountDollars;
        setPriceInfo({
          amount: chargeTotal,
          skip: false,
          clientSecret,
          quoteId: quote?.quoteId,
        });

        const { error } = await initPaymentSheet({
          paymentIntentClientSecret: clientSecret,
          merchantDisplayName: "NetQwix",
        });
        if (isStale()) return null;
        if (error) {
          throw new Error(error.message || "Could not open card checkout.");
        }
        setPaymentReady(true);
        setSetupError(null);
        return { clientSecret, quoteId: quote?.quoteId };
      } catch (e: unknown) {
        if (isStale()) return null;
        const message = getApiErrorMessage(e, "Could not set up payment.");
        if (__DEV__) {
          // eslint-disable-next-line no-console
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
      trainerStripeId,
      commission,
      couponCode,
      initPaymentSheet,
      bookingType,
      billing.country,
      billing.state,
      user,
      trainer,
      promoDiscountAmount,
      promoSponsorType,
      wallet.available,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate key gate
  }, [bootstrapKey]);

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
      onNext();
    },
    [onPaymentComplete, onNext]
  );

  const handleWalletPay = useCallback(async () => {
    if (!requireOnlineForMoney()) return;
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
      Alert.alert("Wallet payment", getApiErrorMessage(e, "Could not verify PIN."));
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
      const setup = await setupCardPayment(mixedSplit.cardPortion);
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
      const { error } = await presentPaymentSheet();
      if (error) {
        if (error.code !== "Canceled") {
          Alert.alert("Payment failed", error.message);
        }
        return;
      }
      const intentId = setup.clientSecret?.split("_secret_")[0] ?? null;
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
      Alert.alert("Payment", getApiErrorMessage(e, "Could not complete mixed payment."));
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
  ]);

  const handlePay = useCallback(async () => {
    if (!requireOnlineForMoney()) return;
    if (priceInfo?.skip || payableAmount <= 0) {
      await completePayment({ paymentIntentId: null, chargingPrice: 0 });
      return;
    }
    setPaying(true);
    try {
      const { error } = await presentPaymentSheet();
      if (error) {
        if (error.code !== "Canceled") {
          Alert.alert("Payment failed", error.message);
        }
        return;
      }
      const intentId = priceInfo?.clientSecret?.split("_secret_")[0] ?? null;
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
  }, [priceInfo, presentPaymentSheet, completePayment, totalToCharge, pricingQuote, payableAmount]);

  const isFree = payableAmount <= 0 || priceInfo?.skip === true;
  const hasDiscount =
    promoResult?.valid &&
    promoResult.discount_amount != null &&
    promoResult.discount_amount > 0;

  return (
    <View testID="wizard-step-payment" style={sharedStepStyles.card}>
      <Text style={sharedStepStyles.sectionTitle}>Payment</Text>
      {!online ? (
        <View
          style={styles.offlineBox}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Ionicons name="cloud-offline-outline" size={20} color={c.danger} />
          <Text style={styles.offlineText}>
            You're offline. Connect to book or pay — we won't charge from a
            cached quote.
          </Text>
        </View>
      ) : null}

      <View style={styles.summaryBox}>
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Duration</Text>
          <Text style={styles.summaryValue}>{lengthLabel}</Text>
        </View>
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Hourly rate</Text>
          <Text style={styles.summaryValue}>
            {hourlyRate > 0 ? `$${hourlyRate}/hr` : "Free"}
          </Text>
        </View>
        {hasDiscount ? (
          <>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Subtotal</Text>
              <Text style={styles.summaryValue}>
                {fmt(expectedPrice, { currency: activeCurrency })}
              </Text>
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Discount</Text>
              <Text style={[styles.summaryValue, styles.promoApplied]}>
                -{fmt(promoResult!.discount_amount!, { currency: activeCurrency })}
                {promoResult?.display_label ? ` (${promoResult.display_label})` : ""}
              </Text>
            </View>
          </>
        ) : null}
        {couponCode.trim() ? (
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>Promo</Text>
            <Text style={[styles.summaryValue, styles.promoApplied]}>{couponCode.trim()}</Text>
          </View>
        ) : null}
      </View>

      {!isFree && payableAmount > 0 ? (
        <PricingBreakdownSummary
          sessionSubtotal={expectedPrice}
          pricingQuote={wallet.canPayWithWallet ? walletPricingQuote ?? pricingQuote : pricingQuote}
          chargeTotal={totalToCharge}
          currency={activeCurrency}
          promoDiscount={promoDiscountAmount > 0 ? promoDiscountAmount : undefined}
          promoLabel={promoLabel}
          walletPortionDollars={canPayMixed ? mixedSplit.walletPortion : undefined}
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
          <Ionicons name="alert-circle-outline" size={22} color={c.danger} />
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

      {!loading && payableAmount > 0 && !isFree ? (
        <SavedCardHint label={savedCard.label} loading={savedCard.isLoading} />
      ) : null}

      {!loading && !setupError && wallet.walletPayEnabled && !isFree && wallet.canPayWithWallet ? (
        <>
          {wallet.needsPinSetup ? (
            <WalletPinSetupBanner onSetupPin={onSetupPin} />
          ) : wallet.needsPin && !pinSessionToken ? (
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
          ) : null}
          <Text style={sharedStepStyles.muted}>
            Spendable balance: {fmt(wallet.available, { currency: activeCurrency })}
          </Text>
          <Pressable
            testID="wizard-payment-wallet"
            style={[sharedStepStyles.primaryBtn, paying && sharedStepStyles.btnDisabled]}
            onPress={handleWalletPay}
            disabled={wallet.needsPinSetup || paying || paySuccess || !online}
            accessibilityRole="button"
            accessibilityLabel={`Pay ${fmt(totalToCharge, { currency: activeCurrency })} with wallet`}
            accessibilityState={{
              disabled: wallet.needsPinSetup || paying || paySuccess || !online,
              busy: paying,
            }}
          >
            {paying || paySuccess ? (
              <LoadingSuccessLabel loading={paying && !paySuccess} success={paySuccess} color={c.brandTextOn}>
                <>
                  <Ionicons name="wallet-outline" size={18} color={c.brandTextOn} />
                  <Text style={sharedStepStyles.primaryBtnText}>
                    Pay {fmt(totalToCharge, { currency: activeCurrency })} with wallet (
                    {fmt(wallet.available, { currency: activeCurrency })} available)
                  </Text>
                </>
              </LoadingSuccessLabel>
            ) : (
              <>
                <Ionicons name="wallet-outline" size={18} color={c.brandTextOn} />
                <Text style={sharedStepStyles.primaryBtnText}>
                  Pay {fmt(totalToCharge, { currency: activeCurrency })} with wallet (
                  {fmt(wallet.available, { currency: activeCurrency })} available)
                </Text>
              </>
            )}
          </Pressable>
          <Pressable
            testID="wizard-payment-card"
            style={[sharedStepStyles.primaryBtn, styles.cardBtn, (!paymentReady || paying) && sharedStepStyles.btnDisabled]}
            disabled={!paymentReady || paying || !online}
            onPress={handlePay}
            accessibilityRole="button"
            accessibilityLabel="Pay with card"
            accessibilityState={{
              disabled: !paymentReady || paying || !online,
              busy: paying,
            }}
          >
            {paying || paySuccess ? (
              <LoadingSuccessLabel loading={paying && !paySuccess} success={paySuccess} color={c.iconPrimary}>
                <>
                  <Ionicons name="card-outline" size={18} color={c.iconPrimary} />
                  <Text style={[sharedStepStyles.primaryBtnText, { color: c.iconPrimary }]}>
                    Pay with card
                  </Text>
                </>
              </LoadingSuccessLabel>
            ) : (
              <>
                <Ionicons name="card-outline" size={18} color={c.iconPrimary} />
                <Text style={[sharedStepStyles.primaryBtnText, { color: c.iconPrimary }]}>
                  Pay with card
                </Text>
              </>
            )}
          </Pressable>
        </>
      ) : null}

      {!loading && !setupError && canPayMixed ? (
        <>
          {wallet.needsPinSetup ? (
            <WalletPinSetupBanner onSetupPin={onSetupPin} />
          ) : wallet.needsPin && !pinSessionToken ? (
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
          ) : null}
          <Text style={sharedStepStyles.muted}>
            Spendable balance: {fmt(wallet.available, { currency: activeCurrency })}
          </Text>
          <Pressable
            testID="wizard-payment-mixed"
            style={[sharedStepStyles.primaryBtn, (loading || paying || wallet.needsPinSetup) && sharedStepStyles.btnDisabled]}
            disabled={loading || paying || paySuccess || wallet.needsPinSetup || !online}
            onPress={handleMixedPay}
            accessibilityRole="button"
            accessibilityLabel={`Pay ${fmt(mixedSplit.walletPortion, { currency: activeCurrency })} from wallet and ${fmt(mixedSplit.cardPortion, { currency: activeCurrency })} by card`}
            accessibilityState={{
              disabled:
                loading || paying || paySuccess || wallet.needsPinSetup || !online,
              busy: paying,
            }}
          >
            {paying || paySuccess ? (
              <LoadingSuccessLabel loading={paying && !paySuccess} success={paySuccess} color={c.brandTextOn}>
                <>
                  <Ionicons name="wallet-outline" size={18} color={c.brandTextOn} />
                  <Text style={sharedStepStyles.primaryBtnText}>
                    Pay {fmt(mixedSplit.walletPortion, { currency: activeCurrency })} wallet +{" "}
                    {fmt(mixedSplit.cardPortion, { currency: activeCurrency })} card
                  </Text>
                </>
              </LoadingSuccessLabel>
            ) : (
              <>
                <Ionicons name="wallet-outline" size={18} color={c.brandTextOn} />
                <Text style={sharedStepStyles.primaryBtnText}>
                  Pay {fmt(mixedSplit.walletPortion, { currency: activeCurrency })} wallet +{" "}
                  {fmt(mixedSplit.cardPortion, { currency: activeCurrency })} card
                </Text>
              </>
            )}
          </Pressable>
        </>
      ) : null}

      {!loading && !setupError && wallet.walletPayEnabled && !isFree && !wallet.canPayWithWallet && wallet.shortfall > 0 && !canPayMixed ? (
        <View style={styles.shortfallBox}>
          <Text style={sharedStepStyles.muted}>
            Need {fmt(wallet.shortfall, { currency: activeCurrency })} more in your wallet.
          </Text>
          {onAddFunds ? (
            <Pressable
              onPress={() => onAddFunds(wallet.shortfall)}
              style={styles.addFundsLink}
              accessibilityRole="button"
              accessibilityLabel={`Add funds, need ${fmt(wallet.shortfall, { currency: activeCurrency })} more`}
            >
              <Text style={styles.addFundsText}>Add funds</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!loading && !setupError && (
        <Pressable
          testID="wizard-payment-primary"
          style={[
            sharedStepStyles.primaryBtn,
            ((!paymentReady && !isFree && !(wallet.canPayWithWallet && wallet.walletPayEnabled)) ||
              paying) &&
              sharedStepStyles.btnDisabled,
            wallet.canPayWithWallet && wallet.walletPayEnabled && !isFree && styles.cardBtn,
          ]}
          disabled={
            paying ||
            paySuccess ||
            !online ||
            (!paymentReady && !isFree && !(wallet.canPayWithWallet && wallet.walletPayEnabled))
          }
          onPress={handlePay}
          accessibilityRole="button"
          accessibilityLabel={
            isFree
              ? "Continue, free"
              : wallet.canPayWithWallet && wallet.walletPayEnabled
                ? "Pay with card"
                : `Pay ${fmt(payableAmount, { currency: activeCurrency })}`
          }
          accessibilityState={{
            disabled:
              paying ||
              paySuccess ||
              !online ||
              (!paymentReady &&
                !isFree &&
                !(wallet.canPayWithWallet && wallet.walletPayEnabled)),
            busy: paying,
          }}
        >
          {paying || paySuccess ? (
            <LoadingSuccessLabel
              loading={paying && !paySuccess}
              success={paySuccess}
              color={wallet.canPayWithWallet && !isFree ? c.iconPrimary : c.brandTextOn}
            >
              <>
                <Ionicons
                  name={isFree ? "checkmark-circle" : "card-outline"}
                  size={18}
                  color={wallet.canPayWithWallet && !isFree ? c.iconPrimary : c.brandTextOn}
                />
                <Text
                  style={[
                    sharedStepStyles.primaryBtnText,
                    wallet.canPayWithWallet && !isFree && { color: c.iconPrimary },
                  ]}
                >
                  {isFree
                    ? "Continue (free)"
                    : wallet.canPayWithWallet && wallet.walletPayEnabled
                      ? "Pay with card"
                      : `Pay ${fmt(payableAmount, { currency: activeCurrency })}`}
                </Text>
              </>
            </LoadingSuccessLabel>
          ) : (
            <>
              <Ionicons
                name={isFree ? "checkmark-circle" : "card-outline"}
                size={18}
                color={wallet.canPayWithWallet && !isFree ? c.iconPrimary : c.brandTextOn}
              />
              <Text
                style={[
                  sharedStepStyles.primaryBtnText,
                  wallet.canPayWithWallet && !isFree && { color: c.iconPrimary },
                ]}
              >
                {isFree
                  ? "Continue (free)"
                  : wallet.canPayWithWallet && wallet.walletPayEnabled
                    ? "Pay with card"
                    : `Pay ${fmt(payableAmount, { currency: activeCurrency })}`}
              </Text>
            </>
          )}
        </Pressable>
      )}

      {!loading && !setupError && !isFree && priceInfo?.clientSecret && online ? (
        <PlatformPayButtonRow
          clientSecret={priceInfo.clientSecret}
          amount={totalToCharge}
          currency={activeCurrency}
          merchantName="NetQwix"
          onSuccess={async (intentId) => {
            if (!requireOnlineForMoney()) return;
            await completePayment({
              paymentIntentId: intentId,
              chargingPrice: totalToCharge,
              paymentMethod: "card",
              quoteId: pricingQuote?.quoteId ?? priceInfo?.quoteId,
              pricingQuote,
            });
          }}
          onError={(msg) => Alert.alert("Payment failed", msg)}
        />
      ) : null}
    </View>
  );
}

function usePaymentStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      summaryBox: {
        backgroundColor: palette.surfaceMuted,
        borderRadius: radii.md,
        padding: space.md,
        gap: 8,
      },
      summaryLine: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 12,
      },
      summaryKey: {
        fontSize: 15,
        fontWeight: "700",
        color: palette.iconPrimary,
        width: 100,
      },
      summaryValue: { flex: 1, fontSize: 15, color: palette.text },
      bold: { fontWeight: "700" },
      promoApplied: { color: palette.success },
      loadingBox: {
        alignItems: "center",
        gap: 8,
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
        flex: 1,
        color: palette.text,
        fontSize: 14,
        lineHeight: 20,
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
      pinInput: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        padding: space.md,
        marginBottom: space.sm,
        backgroundColor: palette.input,
        color: palette.text,
      },
      shortfallBox: { marginBottom: space.sm, gap: 4 },
      addFundsLink: { alignSelf: "flex-start" },
      addFundsText: { color: palette.iconPrimary, fontWeight: "600" },
    })
  );
}
