import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { useAuth } from "../../auth/context/AuthContext";
import { useInstantLesson } from "../InstantLessonContext";
import {
  addTraineeClipsToBookedSession,
  fetchMyClipsForBooking,
} from "../instantLessonClipsApi";
import { MAX_CLIPS, WIZARD_STEPS, wizardStepIndex } from "./constants";
import { parseInstantBookingMeta } from "./parseInstantBookingLessonId";
import type { WizardStep, WizardTrainer } from "./types";
import type { PaymentCompletePayload } from "../../booking-core/components/WizardStepPayment";
import { idempotencyHeaders, newIdempotencyKey } from "../../../lib/idempotency";
import { clearPendingPayment } from "../../../lib/pendingPaymentGuard";
import { queryKeys } from "../../../lib/queryKeys";
import { navigateToWalletTopUp } from "../../../navigation/navigationRef";
import { fetchWalletBalance } from "../../wallet/walletApi";
import { fetchInstantLessonEligibility } from "../../home/api/homeApi";
import { useSessionPricingQuote } from "../../payments/useSessionPricingQuote";
import type { PricingQuote } from "../../payments/pricingTypes";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import {
  assertOnlineForMoney,
  requireOnlineForMoney,
} from "../../../lib/network/requireOnlineForMoney";
import { confirmProceedToPaymentIfWalletShort } from "../../../lib/booking/bookingWalletGuard";
import { postReferralPreviewCheckout } from "../../referral/api/referralApi";
import {
  promoDisplayLabel,
  promoSponsorFromResult,
} from "../../../lib/promo/promoDisplay";
import { useWalletBalance } from "../../wallet/hooks/useWalletBalance";
import {
  resolvePinSessionTokenForSubmit,
  validateWalletPinBeforeSubmit,
} from "../../wallet/security/walletPinPaymentFlow";
import { getTrainerBookability } from "../../../lib/trainer/bookability";
import { useBookingClips, useBookingPromo, useBookingPayment } from "../../booking-core";
import { getTrainerHourlyRate } from "../../bookexpert/lib/trainerUtils";

function trainerIdOf(t: WizardTrainer): string {
  if (!t) return "";
  const nested = (t as { userInfo?: { _id?: unknown; id?: unknown } }).userInfo;
  return String(t._id ?? t.id ?? nested?._id ?? nested?.id ?? "");
}

function trainerNameOf(t: WizardTrainer): string {
  if (!t) return "";
  return String(t.fullname ?? t.fullName ?? "Expert");
}

type UseWizardArgs = {
  visible: boolean;
  trainer: WizardTrainer;
  onDismiss: () => void;
  /** Videos pre-selected via the "Book" button on a clip. */
  initialClipIds?: readonly string[];
};

export function useInstantLessonBookingWizard({ visible, trainer, onDismiss, initialClipIds }: UseWizardArgs) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { startBooking, restoreBooking } = useInstantLesson();
  // Waiting modal must not present while this pageSheet is still dismissing
  // (stacked native modals leave an invisible layer that eats every touch).
  const revealBookingPendingRef = useRef(false);
  const revealBookingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealBookingAfterDismiss = useCallback(() => {
    if (revealBookingTimerRef.current) {
      clearTimeout(revealBookingTimerRef.current);
      revealBookingTimerRef.current = null;
    }
    if (!revealBookingPendingRef.current) return;
    revealBookingPendingRef.current = false;
    restoreBooking();
  }, [restoreBooking]);
  useEffect(
    () => () => {
      if (revealBookingTimerRef.current) clearTimeout(revealBookingTimerRef.current);
    },
    []
  );
  /** One key per wizard open — retries reuse it instead of minting a new lock race. */
  const bookIdempotencyKeyRef = useRef<string | null>(null);

  const [step, setStep] = useState<WizardStep>("duration");
  const [durationMinutes, setDurationMinutesState] = useState(30);
  const {
    paymentIntentId,
    setPaymentIntentId,
    paymentMethod,
    pinSessionToken,
    walletAmount,
    quoteId,
    setQuoteId,
    chargingPrice,
    setChargingPrice,
    pricingQuote,
    setPricingQuote,
    handlePaymentComplete,
    resetPayment,
  } = useBookingPayment();

  const tid = trainerIdOf(trainer);
  const tname = trainerNameOf(trainer);
  const userStripeId = String(
    (user as Record<string, unknown>)?.stripe_account_id ?? ""
  );



  useEffect(() => {
    if (visible) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.wallet.balance,
        queryFn: fetchWalletBalance,
      });
    }
  }, [visible, queryClient]);

  const eligibilityQuery = useQuery({
    queryKey: queryKeys.instant.eligibility(tid, durationMinutes),
    queryFn: () => fetchInstantLessonEligibility(tid, durationMinutes),
    enabled: visible && !!tid && durationMinutes > 0,
    staleTime: 15_000,
  });

  const trainerHourlyRate = getTrainerHourlyRate(trainer as Record<string, unknown>) ?? 0;
  const bookability = useMemo(
    () =>
      getTrainerBookability(trainer as Record<string, unknown>, {
        requireAvailability: false,
      }),
    [trainer]
  );
  const expectedPrice = Number(((trainerHourlyRate / 60) * durationMinutes).toFixed(2));
  const requiresPayment = trainerHourlyRate > 0 && expectedPrice > 0;

  const { selectedClipIds, clipsQuery, flatClips, selectedClips, toggleClip, resetClips } =
    useBookingClips(visible, initialClipIds);

  const {
    couponCode,
    setCouponCode,
    couponError,
    setCouponError,
    promoValidating,
    promoResult,
    visiblePromos,
    validateCoupon,
    handleApplyPromo,
    handleRemovePromo,
    settlePromo,
    clearPromoResult,
    resetPromo,
    promoDiscountAmount,
    promoSponsorType,
    promoLabel,
    payableAmount,
  } = useBookingPromo({ visible, bookingType: "instant", trainerId: tid, expectedPrice });
  const preQuoteAmount = payableAmount;

  const setDurationMinutes = useCallback(
    (minutes: number) => {
      setDurationMinutesState(minutes);
      clearPromoResult();
    },
    [clearPromoResult]
  );

  const resetWizard = useCallback(() => {
    setStep("duration");
    setDurationMinutesState(30);
    resetPromo();
    resetClips();
    bookIdempotencyKeyRef.current = null;
    resetPayment();
  }, [resetPromo, resetClips, resetPayment]);

  useEffect(() => {
    if (!visible) resetWizard();
  }, [visible, resetWizard]);


  const { data: walletBalance } = useWalletBalance(visible);
  const walletAvailable = walletBalance?.balances?.available ?? 0;

  const { quote: durationPreviewQuote, quoteLoading: durationQuoteLoading } =
    useSessionPricingQuote({
      enabled: visible && step !== "payment" && !!tid,
      productType: "instant_lesson",
      trainerId: tid,
      expectedPrice,
      preQuoteAmount,
      promoDiscountAmount,
      promoSponsorType,
      walletAvailable,
      user: user as Record<string, unknown>,
    });

  useEffect(() => {
    setPricingQuote(null);
    setQuoteId(undefined);
  }, [promoDiscountAmount, promoSponsorType]);

  const submitMutation = useMutation({
    mutationFn: async (paymentOverride?: PaymentCompletePayload) => {
      assertOnlineForMoney();
      if (!tid) throw new Error("Missing trainer.");

      const resolvedPaymentIntentId =
        paymentOverride?.paymentIntentId ?? paymentIntentId;
      const resolvedChargingPrice =
        paymentOverride?.chargingPrice ?? chargingPrice;
      const resolvedPaymentMethod =
        paymentOverride?.paymentMethod ?? paymentMethod;
      const resolvedWalletAmount =
        paymentOverride?.walletAmount ?? walletAmount;
      const resolvedPinSessionToken =
        paymentOverride?.pinSessionToken ?? pinSessionToken;
      const resolvedQuoteId =
        paymentOverride?.quoteId ??
        paymentOverride?.pricingQuote?.quoteId ??
        quoteId;

      const bookingPayload: Record<string, unknown> = {
        trainer_id: tid,
        booked_date: new Date().toISOString(),
        duration: durationMinutes,
        charging_price: expectedPrice,
      };
      if (requiresPayment && resolvedChargingPrice > 0) {
        const pinToken = await resolvePinSessionTokenForSubmit(resolvedPinSessionToken);
        const pinErr = validateWalletPinBeforeSubmit({
          paymentMethod: resolvedPaymentMethod,
          chargingPrice: resolvedChargingPrice,
          walletAmount: resolvedWalletAmount,
          pinSet: walletBalance?.pinSet,
          pinSessionToken: pinToken,
        });
        if (pinErr) throw new Error(pinErr);
        if (resolvedPaymentMethod === "wallet") {
          bookingPayload.payment_method = "wallet";
          if (pinToken) bookingPayload.pin_session_token = pinToken;
        } else if (resolvedPaymentMethod === "mixed") {
          bookingPayload.payment_method = "mixed";
          bookingPayload.wallet_amount = resolvedWalletAmount ?? 0;
          bookingPayload.payment_intent_id = resolvedPaymentIntentId;
          if (pinToken) bookingPayload.pin_session_token = pinToken;
        } else if (resolvedPaymentIntentId) {
          bookingPayload.payment_intent_id = resolvedPaymentIntentId;
        } else {
          throw new Error("Complete payment before sending your request.");
        }
      }
      if (couponCode.trim()) bookingPayload.coupon_code = couponCode.trim();
      if (resolvedQuoteId) bookingPayload.quote_id = resolvedQuoteId;
      if (!bookIdempotencyKeyRef.current) {
        bookIdempotencyKeyRef.current = newIdempotencyKey("book-instant");
      }
      const res = await apiClient.post(API_ROUTES.trainee.bookInstantMeeting, bookingPayload, {
        headers: idempotencyHeaders(bookIdempotencyKeyRef.current),
      });
      const { lessonId, acceptDeadlineAt } = parseInstantBookingMeta(res);
      if (!lessonId) throw new Error("Server did not return a booking id.");
      if (selectedClipIds.length > 0) {
        try {
          await addTraineeClipsToBookedSession(lessonId, selectedClipIds);
        } catch (e: unknown) {
          const err = e as { response?: { data?: { message?: string } }; message?: string };
          const msg = err?.response?.data?.message ?? err?.message ?? "Videos could not be linked.";
          Alert.alert("Videos", `${msg} You can still continue; add videos from the session later if needed.`);
        }
      }
      const traineeId = String((user as Record<string, unknown>)?._id ?? (user as Record<string, unknown>)?.id ?? "");
      startBooking({
        lessonId,
        coachId: tid,
        traineeId,
        trainerName: tname,
        durationMinutes,
        acceptDeadlineAt,
        minimized: true,
      });
    },
    onSuccess: () => {
      void clearPendingPayment("instant");
      revealBookingPendingRef.current = true;
      onDismiss();
      resetWizard();
      // Modal onDismiss is the primary signal; this covers platforms/paths where it never fires.
      revealBookingTimerRef.current = setTimeout(revealBookingAfterDismiss, 700);
    },
    onError: (err: unknown) => {
      const msg = getApiErrorMessage(err, "Could not book the instant lesson.");
      if (/already handling another request/i.test(msg)) {
        Alert.alert(
          "Request status",
          "Your request may already be with the coach. Check Sessions."
        );
        onDismiss();
        resetWizard();
        return;
      }
      Alert.alert("Booking failed", msg);
    },
  });

  const runSubmit = useCallback(
    (paymentOverride?: PaymentCompletePayload) => {
      if (submitMutation.isPending) return;
      if (!bookability.ok || trainerHourlyRate <= 0) {
        Alert.alert(
          "Not bookable yet",
          bookability.message ||
            "This expert needs to finish their profile before you can book."
        );
        return;
      }
      if (!validateCoupon()) return;
      const charge = paymentOverride?.chargingPrice ?? chargingPrice;
      const method = paymentOverride?.paymentMethod ?? paymentMethod;
      const intentId = paymentOverride?.paymentIntentId ?? paymentIntentId;
      if (requiresPayment && payableAmount > 0 && charge > 0) {
        const paid = method === "wallet" || method === "mixed" || !!intentId;
        if (!paid) {
          Alert.alert(
            "Payment required",
            "Pay with your wallet or card before sending the request."
          );
          return;
        }
      }
      if (eligibilityQuery.data && !eligibilityQuery.data.eligible) {
        Alert.alert(
          "Cannot book now",
          eligibilityQuery.data.reasons.join("\n") ||
            "This coach is not available for an instant lesson."
        );
        return;
      }
      if (!requireOnlineForMoney()) return;
      submitMutation.mutate(paymentOverride);
    },
    [
      bookability,
      trainerHourlyRate,
      validateCoupon,
      submitMutation,
      eligibilityQuery.data,
      requiresPayment,
      payableAmount,
      chargingPrice,
      paymentMethod,
      paymentIntentId,
    ]
  );

  const handlePayAndConfirm = useCallback(
    (payload: PaymentCompletePayload) => {
      handlePaymentComplete(payload);
      runSubmit(payload);
    },
    [handlePaymentComplete, runSubmit]
  );

  const goNext = useCallback(() => {
    const i = wizardStepIndex(step);
    if (step === "duration") {
      void settlePromo().then((ok) => {
        if (ok) setStep(WIZARD_STEPS[i + 1]!);
      });
      return;
    }
    if (step === "confirm") {
      // Web goNextFromConfirm: free requests send from here; paid ones continue to payment.
      if (payableAmount <= 0) {
        handlePayAndConfirm({ paymentIntentId: null, chargingPrice: 0 });
        return;
      }
      void (async () => {
        const quoteTotal = chargeTotalDollars(durationPreviewQuote) ?? payableAmount;
        const ok = await confirmProceedToPaymentIfWalletShort(quoteTotal, (shortfall) => {
          navigateToWalletTopUp(shortfall);
        });
        if (ok) setStep("payment");
      })();
      return;
    }
    if (i < WIZARD_STEPS.length - 1) setStep(WIZARD_STEPS[i + 1]!);
  }, [step, settlePromo, payableAmount, durationPreviewQuote, handlePayAndConfirm]);

  const goBack = useCallback(() => {
    const i = wizardStepIndex(step);
    if (i <= 0) {
      onDismiss();
      return;
    }
    setStep(WIZARD_STEPS[i - 1]!);
  }, [step, onDismiss]);

  const stepNum = wizardStepIndex(step) + 1;
  const totalSteps = WIZARD_STEPS.length;

  return {
    revealBookingAfterDismiss,
    step,
    stepNum,
    totalSteps,
    trainer,
    trainerName: tname,
    durationMinutes,
    setDurationMinutes,
    couponCode,
    setCouponCode,
    couponError,
    setCouponError,
    selectedClipIds,
    toggleClip,
    clipsQuery,
    flatClips,
    selectedClips,
    goNext,
    goBack,
    handlePayAndConfirm,
    submitIsPending: submitMutation.isPending,
    userStripeId,
    handlePaymentComplete,
    paymentIntentId,
    chargingPrice,
    pricingQuote,
    durationPreviewQuote,
    durationQuoteLoading,
    hourlyRate: trainerHourlyRate,
    payableAmount,
    promoValidating,
    promoResult,
    promoDiscountAmount,
    promoLabel,
    promoSponsorType,
    handleApplyPromo,
    handleRemovePromo,
    visiblePromos,
    expectedPrice,
    eligibility: eligibilityQuery.data,
    eligibilityLoading: eligibilityQuery.isLoading,
    paymentMethod,
    walletAmount,
  };
}
