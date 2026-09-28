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
import type { PaymentCompletePayload } from "./steps/WizardStepPayment";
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
};

export function useInstantLessonBookingWizard({ visible, trainer, onDismiss }: UseWizardArgs) {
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
  const setDurationMinutes = useCallback((minutes: number) => {
    setDurationMinutesState(minutes);
    setPromoResult(null);
    setCouponError("");
  }, []);
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"wallet" | "card" | "mixed" | undefined>();
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [walletAmount, setWalletAmount] = useState<number | undefined>();
  const [quoteId, setQuoteId] = useState<string | undefined>();
  const [chargingPrice, setChargingPrice] = useState(0);
  const [pricingQuote, setPricingQuote] = useState<PricingQuote | null>(null);
  const [promoValidating, setPromoValidating] = useState(false);
  const [promoResult, setPromoResult] = useState<{
    valid: boolean;
    discount_type?: string;
    discount_value?: number;
    discount_amount?: number;
    final_amount?: number;
    display_label?: string;
    sponsor_type?: string | null;
  } | null>(null);
  const [visiblePromos, setVisiblePromos] = useState<any[]>([]);

  const tid = trainerIdOf(trainer);
  const tname = trainerNameOf(trainer);
  const userStripeId = String(
    (user as Record<string, unknown>)?.stripe_account_id ?? ""
  );

  const handlePaymentComplete = useCallback(
    (payload: {
      paymentIntentId: string | null;
      chargingPrice: number;
      paymentMethod?: "wallet" | "card" | "mixed";
      walletAmount?: number;
      pinSessionToken?: string;
      quoteId?: string;
      pricingQuote?: PricingQuote | null;
    }) => {
      setPaymentIntentId(payload.paymentIntentId);
      setChargingPrice(payload.chargingPrice);
      setPaymentMethod(payload.paymentMethod);
      setWalletAmount(payload.walletAmount);
      setPinSessionToken(payload.pinSessionToken);
      setQuoteId(payload.quoteId ?? payload.pricingQuote?.quoteId);
      if (payload.pricingQuote) setPricingQuote(payload.pricingQuote);
    },
    []
  );

  const resetWizard = useCallback(() => {
    setStep("duration");
    setDurationMinutesState(30);
    setCouponCode("");
    setCouponError("");
    setSelectedClipIds([]);
    bookIdempotencyKeyRef.current = null;
    setPaymentIntentId(null);
    setPaymentMethod(undefined);
    setPinSessionToken(undefined);
    setQuoteId(undefined);
    setChargingPrice(0);
    setPromoResult(null);
    setPromoValidating(false);
  }, []);

  useEffect(() => {
    if (visible) {
      const promoUrl = tid
        ? `${API_ROUTES.promo.visible}?trainer_id=${encodeURIComponent(tid)}`
        : API_ROUTES.promo.visible;
      apiClient
        .get(promoUrl)
        .then((res: any) => setVisiblePromos(res?.data?.data || []))
        .catch(() => {});
      void queryClient.prefetchQuery({
        queryKey: queryKeys.wallet.balance,
        queryFn: fetchWalletBalance,
      });
    }
  }, [visible, queryClient, tid]);

  useEffect(() => {
    if (!visible) resetWizard();
  }, [visible, resetWizard]);

  const eligibilityQuery = useQuery({
    queryKey: queryKeys.instant.eligibility(tid, durationMinutes),
    queryFn: () => fetchInstantLessonEligibility(tid, durationMinutes),
    enabled: visible && !!tid && durationMinutes > 0,
    staleTime: 15_000,
  });

  const clipsQuery = useQuery({
    queryKey: queryKeys.instant.wizardClips,
    queryFn: fetchMyClipsForBooking,
    // Web parity: locker loads on open so the clips step renders without a spinner.
    enabled: visible,
    staleTime: 30_000,
  });

  const flatClips = clipsQuery.data ?? [];
  const selectedClips = useMemo(
    () => flatClips.filter((clip) => selectedClipIds.includes(String(clip._id))),
    [flatClips, selectedClipIds]
  );

  const toggleClip = useCallback((id: string) => {
    setSelectedClipIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // WizardStepClips shows the limit notice inline; this is the state guard.
      if (prev.length >= MAX_CLIPS) return prev;
      return [...prev, id];
    });
  }, []);

  const validateCoupon = useCallback(() => {
    if (couponCode.length > 50) {
      setCouponError("Promo code cannot exceed 50 characters.");
      return false;
    }
    setCouponError("");
    return true;
  }, [couponCode]);

  const trainerHourlyRate = getTrainerHourlyRate(trainer as Record<string, unknown>) ?? 0;
  const bookability = useMemo(
    () => getTrainerBookability(trainer as Record<string, unknown>),
    [trainer]
  );
  const expectedPrice = Number(((trainerHourlyRate / 60) * durationMinutes).toFixed(2));
  const requiresPayment = trainerHourlyRate > 0 && expectedPrice > 0;

  const handleApplyPromo = useCallback(async () => {
    if (!couponCode.trim()) {
      setCouponError("Please enter a promo code.");
      return;
    }
    if (!validateCoupon()) return;
    setPromoValidating(true);
    try {
      const res = await apiClient.post(API_ROUTES.promo.validate, {
        code: couponCode.trim(),
        booking_type: "instant",
        amount: expectedPrice,
        trainer_id: tid || undefined,
      });
      const data = res?.data;
      if (data?.valid) {
        setPromoResult(data);
        setCouponError("");
        void queryClient.invalidateQueries({
          queryKey: queryKeys.referral.checkoutPreview(
            "instant",
            expectedPrice,
            couponCode.trim(),
            tid
          ),
        });
      } else {
        setPromoResult(null);
        setCouponError(data?.reason || "Invalid promo code.");
      }
    } catch (err) {
      setPromoResult(null);
      setCouponError(getApiErrorMessage(err, "Failed to validate promo code."));
    } finally {
      setPromoValidating(false);
    }
  }, [couponCode, validateCoupon, expectedPrice, queryClient, tid]);

  const handleRemovePromo = useCallback(() => {
    setCouponCode("");
    setPromoResult(null);
    setCouponError("");
  }, []);

  const checkoutPreviewQuery = useQuery({
    queryKey: queryKeys.referral.checkoutPreview(
      "instant",
      expectedPrice,
      couponCode.trim(),
      tid
    ),
    queryFn: () =>
      postReferralPreviewCheckout({
        amount: expectedPrice,
        booking_type: "instant",
        coupon_code: couponCode.trim() || undefined,
        trainer_id: tid || undefined,
      }),
    enabled: visible && expectedPrice > 0,
    staleTime: 20_000,
  });

  const promoDiscountAmount = useMemo(() => {
    const preview = checkoutPreviewQuery.data?.promoDiscount;
    if (preview != null && preview > 0) return Number(preview);
    if (promoResult?.valid && promoResult.discount_amount != null) {
      return Number(promoResult.discount_amount);
    }
    return 0;
  }, [checkoutPreviewQuery.data, promoResult]);

  const promoSponsorType = useMemo(
    () =>
      promoSponsorFromResult(promoResult) ??
      checkoutPreviewQuery.data?.promoSponsorType ??
      undefined,
    [promoResult, checkoutPreviewQuery.data]
  );

  const promoLabel = useMemo(
    () => promoDisplayLabel(promoSponsorType, promoResult?.display_label),
    [promoSponsorType, promoResult?.display_label]
  );

  const payableAmount = useMemo(() => {
    const preview = checkoutPreviewQuery.data;
    if (preview?.finalPrice != null) return Number(preview.finalPrice);
    if (promoResult?.valid && promoResult.final_amount != null) {
      return Number(promoResult.final_amount);
    }
    return expectedPrice;
  }, [checkoutPreviewQuery.data, promoResult, expectedPrice]);

  const preQuoteAmount = payableAmount;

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
    if (step === "duration" && !validateCoupon()) return;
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
  }, [step, validateCoupon, payableAmount, durationPreviewQuote, handlePayAndConfirm]);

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
