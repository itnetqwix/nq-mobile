import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DateTime } from "luxon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { addEventToCalendar } from "../../lib/calendar/addToCalendar";
import { track } from "../../lib/analytics";
import { useAuth } from "../auth/context/AuthContext";
import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
  useNotifications,
} from "../notifications/NotificationContext";
import {
  SCHEDULED_DURATIONS,
  SCHEDULED_BOOKING_BUFFER_MINUTES,
  SCHEDULED_MIN_LEAD_TIME_MINUTES,
  SCHEDULED_WIZARD_STEPS,
  scheduledStepIndex,
  type ScheduledWizardStep,
} from "./constants";
import { queryKeys } from "../../lib/queryKeys";
import { upsertSessionInQueryCaches } from "../../lib/queryInvalidation";
import { confirmProceedToPaymentIfWalletShort } from "../../lib/booking/bookingWalletGuard";
import {
  assertOnlineForMoney,
  requireOnlineForMoney,
} from "../../lib/network/requireOnlineForMoney";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { chargeTotalDollars } from "../payments/pricingTypes";
import { navigateToWalletTopUp } from "../../navigation/navigationRef";
import { bookScheduledSession, fetchDayAvailability, holdScheduledSlot, validateSlotRange } from "./scheduledBookingApi";
import {
  addTraineeClipsToBookedSession,
  parseInstantBookingMeta,
  useBookingClips,
} from "../booking-core";
import {
  buildStartCandidates,
  formatDisplayTime,
  parseSlotTimeOnDate,
  resolveSuggestionDateIso,
  toHHmm,
  windowsFromApiSlots,
  type SlotWindow,
} from "./timeSlotUtils";
import {
  getTrainerField,
  trainerHourlyRate,
  trainerIdOf,
  trainerNameOf,
} from "./trainerUtils";
import { useSessionPricingQuote } from "../payments/useSessionPricingQuote";
import type { PricingQuote } from "../payments/pricingTypes";
import { fetchSmartSchedule, type SmartScheduleSuggestion } from "../ai/smartScheduleApi";
import { useAiConsent } from "../ai/aiConsent";
import { pickAvailableDurations, isSlotConflictMessage } from "./scheduledBookingFlow";
import { resolveTraineeTimeZone } from "../../lib/user/resolveTraineeTimeZone";
import { buildOccupiedSlotChips } from "./daySlotChips";
import { postReferralPreviewCheckout } from "../referral/api/referralApi";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  promoDisplayLabel,
  promoSponsorFromResult,
} from "../../lib/promo/promoDisplay";
import { useWalletBalance } from "../wallet/hooks/useWalletBalance";
import {
  resolvePinSessionTokenForSubmit,
  validateWalletPinBeforeSubmit,
} from "../wallet/security/walletPinPaymentFlow";
import { getTrainerBookability } from "../../lib/trainer/bookability";
import { clearPendingPayment } from "../../lib/pendingPaymentGuard";
import { emitLegalRecheck } from "../../lib/legal/legalRecheckEvents";
import { fetchLegalAcceptanceStatus } from "../content/api/userLegalApi";
import { usePackageCreditFor } from "../packages/packagesApi";
import { useBookingPromo, useBookingPayment } from "../booking-core";

export type ScheduledTrainer = Record<string, unknown> | null;

type Args = {
  visible: boolean;
  trainer: ScheduledTrainer;
  onDismiss: () => void;
  onBooked?: () => void;
  /** Rebook: open on this start (ISO) and pre-pick it if still free. */
  preferredStartIso?: string | null;
  preferredDurationMinutes?: number | null;
  /** Videos pre-selected via the "Book" button on a clip. */
  initialClipIds?: readonly string[];
};

export function useScheduledBookingWizard({
  visible,
  trainer,
  onDismiss,
  onBooked,
  preferredStartIso,
  preferredDurationMinutes,
  initialClipIds,
}: Args) {
  const { user } = useAuth();
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const { emitNotification, pushLocalToast } = useNotifications();

  const [step, setStep] = useState<ScheduledWizardStep>("datetime");
  /**
   * Routine notifications (slot conflicts, hold failures, suggestion
   * issues) can't use the app's toast host — toasts render beneath this
   * wizard's page-sheet Modal — so they surface as an in-wizard banner
   * instead of Alert.alert.
   */
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerTone, setBannerTone] = useState<"error" | "info">("error");
  const showBanner = useCallback((message: string, tone: "error" | "info" = "error") => {
    setBannerTone(tone);
    setBannerMessage(message);
  }, []);
  /** Field-level validation for the datetime step (no time/duration chosen). */
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() =>
    DateTime.now().toISODate()!
  );
  const [selectedStartIso, setSelectedStartIso] = useState<string | null>(null);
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
  const [trainerTimezone, setTrainerTimezone] = useState<string | null>(null);
  const [stepTransitioning, setStepTransitioning] = useState(false);
  /** Set after the request is sent; the modal swaps the wizard for the confirmation view. */
  const [booked, setBooked] = useState<{
    startsAt: Date;
    endsAt?: Date;
    summary: string;
    durationMinutes: number;
  } | null>(null);

  const tid = trainerIdOf(trainer);
  const aiConsented = useAiConsent();
  const smartScheduleQuery = useQuery({
    queryKey: queryKeys.ai.smartSchedule(tid ?? ""),
    queryFn: () => fetchSmartSchedule(tid!),
    enabled: visible && step === "datetime" && !!tid && aiConsented,
    staleTime: 300_000,
    retry: 1,
  });
  const tname = trainerNameOf(trainer);
  const hourlyRate = trainerHourlyRate(trainer);
  const bookability = useMemo(
    () => getTrainerBookability(trainer),
    [trainer]
  );
  const traineeTz = resolveTraineeTimeZone(user as Record<string, unknown> | undefined);
  const userStripeId = String((user as Record<string, unknown>)?.stripe_account_id ?? "");
  const bookedDateIso = useMemo(() => {
    const d = DateTime.fromISO(selectedDate, { zone: traineeTz });
    return d.isValid ? d.toISODate()! : selectedDate.split("T")[0]!;
  }, [selectedDate, traineeTz]);


  const preferredStageRef = useRef<"idle" | "date" | "done">("idle");
  useEffect(() => {
    if (!visible) preferredStageRef.current = "idle";
    if (!visible || !preferredStartIso || preferredStageRef.current !== "idle") return;
    const start = DateTime.fromISO(preferredStartIso).setZone(traineeTz);
    if (!start.isValid || start < DateTime.now()) {
      preferredStageRef.current = "done";
      return;
    }
    preferredStageRef.current = "date";
    setSelectedDate(start.toISODate()!);
    const wanted = SCHEDULED_DURATIONS.find((d) => d === preferredDurationMinutes);
    if (wanted) setDurationMinutesState(wanted);
  }, [visible, preferredStartIso, preferredDurationMinutes, traineeTz]);


  const dayAvailabilityQuery = useQuery({
    queryKey: queryKeys.scheduled.checkSlot(tid, bookedDateIso, traineeTz),
    queryFn: async () => {
      const data = await fetchDayAvailability({
        trainerId: tid,
        bookedDateIso,
        traineeTimeZone: traineeTz,
      });
      if (data.trainerTimezone) setTrainerTimezone(data.trainerTimezone);
      return data;
    },
    enabled: visible && !!tid && !!bookedDateIso,
    staleTime: 30_000,
    refetchInterval: visible && step === "datetime" ? 60_000 : false,
  });

  const slotWindows: SlotWindow[] = useMemo(() => {
    const slots = dayAvailabilityQuery.data?.availableSlots ?? [];
    return windowsFromApiSlots(slots, bookedDateIso, traineeTz);
  }, [dayAvailabilityQuery.data?.availableSlots, bookedDateIso, traineeTz]);

  const candidateDurationMinutes = durationMinutes;

  const startCandidates = useMemo(
    () =>
      buildStartCandidates(slotWindows, candidateDurationMinutes, 15, {
        now: DateTime.now().setZone(traineeTz),
      }),
    [slotWindows, candidateDurationMinutes, traineeTz]
  );

  useEffect(() => {
    if (preferredStageRef.current !== "date" || !preferredStartIso) return;
    if (dayAvailabilityQuery.isLoading || dayAvailabilityQuery.isFetching) return;
    const wantedMs = DateTime.fromISO(preferredStartIso).toMillis();
    if (DateTime.fromMillis(wantedMs, { zone: traineeTz }).toISODate() !== bookedDateIso) return;
    preferredStageRef.current = "done";
    const match = startCandidates.find((c) => c.toMillis() === wantedMs);
    if (!match) {
      showBanner(
        t("scheduledBooking.alerts.preferredTakenBody", {
          defaultValue: "Your usual time is already booked. Pick another time.",
        })
      );
      return;
    }
    setSelectedStartIso(match.toISO());
    // Rebook one-tap: time + length are known, go straight to the checkout steps.
    setStep("promo");
  }, [
    preferredStartIso,
    startCandidates,
    bookedDateIso,
    traineeTz,
    dayAvailabilityQuery.isLoading,
    dayAvailabilityQuery.isFetching,
  ]);

  const occupiedChips = useMemo(() => {
    const rows = dayAvailabilityQuery.data?.daySlots ?? [];
    return buildOccupiedSlotChips(
      rows,
      bookedDateIso,
      traineeTz,
      startCandidates.map((d) => d.toMillis())
    );
  }, [
    dayAvailabilityQuery.data?.daySlots,
    bookedDateIso,
    traineeTz,
    startCandidates,
  ]);

  const dayAvailableDurations = useMemo(() => {
    const now = DateTime.now().setZone(traineeTz);
    return SCHEDULED_DURATIONS.filter(
      (d) => buildStartCandidates(slotWindows, d, 15, { now }).length > 0
    );
  }, [slotWindows, traineeTz]);

  const slotAvailableDurations = useMemo(
    () => pickAvailableDurations(slotWindows, selectedStartIso, traineeTz),
    [selectedStartIso, slotWindows, traineeTz]
  );

  const durationsForPicker =
    step === "datetime" && !selectedStartIso
      ? dayAvailableDurations
      : selectedStartIso
        ? slotAvailableDurations
        : dayAvailableDurations;

  useEffect(() => {
    if (!selectedStartIso) return;
    if (dayAvailabilityQuery.isLoading || dayAvailabilityQuery.isFetching) return;
    const startDay = DateTime.fromISO(selectedStartIso, { zone: traineeTz }).toISODate();
    if (startDay !== bookedDateIso) return;
    const stillValid = startCandidates.some((c) => c.toISO() === selectedStartIso);
    if (!stillValid) setSelectedStartIso(null);
  }, [
    startCandidates,
    selectedStartIso,
    bookedDateIso,
    traineeTz,
    dayAvailabilityQuery.isLoading,
    dayAvailabilityQuery.isFetching,
  ]);

  const selectedStart = useMemo(() => {
    if (!selectedStartIso) return null;
    return DateTime.fromISO(selectedStartIso, { zone: traineeTz });
  }, [selectedStartIso, traineeTz]);

  const sessionEnd = useMemo(() => {
    if (!selectedStart) return null;
    return selectedStart.plus({ minutes: durationMinutes });
  }, [selectedStart, durationMinutes]);

  const availableDurations = useMemo(
    () => pickAvailableDurations(slotWindows, selectedStartIso, traineeTz),
    [selectedStartIso, slotWindows, traineeTz]
  );

  useEffect(() => {
    const pool =
      step === "datetime" && !selectedStartIso ? dayAvailableDurations : availableDurations;
    if (!pool.includes(durationMinutes as (typeof SCHEDULED_DURATIONS)[number])) {
      const fallback = pool[0];
      if (fallback != null) setDurationMinutesState(fallback);
    }
  }, [availableDurations, dayAvailableDurations, durationMinutes, step, selectedStartIso]);

  const validateCurrentSlot = useCallback(async () => {
    if (!tid || !selectedStart || !sessionEnd) {
      return {
        ok: false as const,
        message: t("scheduledBooking.alerts.chooseTimeFirst"),
      };
    }
    const slotCheck = await validateSlotRange({
      trainerId: tid,
      bookedDateIso,
      traineeTimeZone: traineeTz,
      from: toHHmm(selectedStart),
      to: toHHmm(sessionEnd),
    });
    if (slotCheck.isAvailable === false) {
      return {
        ok: false as const,
        message:
          slotCheck.message ?? t("scheduledBooking.alerts.slotUnavailableBody"),
      };
    }
    return { ok: true as const };
  }, [tid, selectedStart, sessionEnd, bookedDateIso, traineeTz, t]);

  const handleSlotUnavailable = useCallback(
    (message?: string, options?: { titleKey?: string; bodyKey?: string }) => {
      showBanner(
        options?.bodyKey
          ? t(options.bodyKey)
          : message ?? t("scheduledBooking.alerts.slotUnavailableBody")
      );
      setSelectedStartIso(null);
      setStep("datetime");
      void dayAvailabilityQuery.refetch();
    },
    [t, dayAvailabilityQuery]
  );

  const returnToDateTime = useCallback(() => {
    setStep("datetime");
  }, []);

  const [holdExpiresAt, setHoldExpiresAt] = useState<number | null>(null);

  const reserveCurrentSlot = useCallback(async (): Promise<boolean> => {
    if (!tid || !selectedStart || !sessionEnd) return false;
    try {
      const hold = await holdScheduledSlot({
        trainerId: tid,
        bookedDateIso,
        traineeTimeZone: traineeTz,
        from: toHHmm(selectedStart),
        to: toHHmm(sessionEnd),
      });
      if (hold.held) {
        // Derive expiresAt from server-supplied field or minutes offset
        const expiresAt = hold.expiresAt
          ? new Date(hold.expiresAt).getTime()
          : hold.expiresInMinutes
            ? Date.now() + hold.expiresInMinutes * 60 * 1000
            : null;
        setHoldExpiresAt(expiresAt);
      }
      return hold.held === true;
    } catch (err) {
      if (__DEV__) {
        console.warn("[scheduledBooking] hold slot failed", err);
      }
      return false;
    }
  }, [tid, selectedStart, sessionEnd, bookedDateIso, traineeTz]);

  const advanceFromPayment = useCallback(() => {
    void (async () => {
      await reserveCurrentSlot();
      const slotOk = await validateCurrentSlot();
      if (!slotOk.ok) {
        handleSlotUnavailable(slotOk.message, {
          titleKey: "scheduledBooking.alerts.bookingFailedPaidTitle",
          bodyKey: "scheduledBooking.alerts.bookingFailedPaidBody",
        });
        return;
      }
      setStep("confirm");
    })();
  }, [reserveCurrentSlot, validateCurrentSlot, handleSlotUnavailable]);

  useEffect(() => {
    if (!visible || step !== "payment" || !tid || !selectedStart || !sessionEnd) return;
    void reserveCurrentSlot();
  }, [visible, step, tid, selectedStart, sessionEnd, reserveCurrentSlot]);

  const expectedPrice = useMemo(
    () => Number(((hourlyRate / 60) * durationMinutes).toFixed(2)),
    [hourlyRate, durationMinutes]
  );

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
    dropUnappliedPromo,
    settlePromo,
    clearPromoResult,
    resetPromo,
    promoDiscountAmount,
    promoSponsorType,
    promoLabel,
    payableAmount,
  } = useBookingPromo({ visible, bookingType: "scheduled", trainerId: tid, expectedPrice });

  const setDurationMinutes = useCallback(
    (minutes: number) => {
      setDurationMinutesState(minutes);
      clearPromoResult();
    },
    [clearPromoResult]
  );

  const resetWizard = useCallback(() => {
    setStep("datetime");
    setSelectedDate(DateTime.now().setZone(traineeTz).toISODate()!);
    setSelectedStartIso(null);
    setDurationMinutesState(30);
    resetClips();
    resetPromo();
    setBooked(null);
    resetPayment();
    setTrainerTimezone(null);
    setBannerMessage(null);
    setSelectionError(null);
  }, [traineeTz, resetPromo, resetClips, resetPayment]);

  useEffect(() => {
    if (!visible) resetWizard();
  }, [visible, resetWizard]);

  const preQuoteAmount = payableAmount;

  const { data: walletBalance } = useWalletBalance(visible);
  const walletAvailable = walletBalance?.balances?.available ?? 0;

  const { quote: durationPreviewQuote, quoteLoading: durationQuoteLoading } =
    useSessionPricingQuote({
      enabled: visible && step === "promo" && !!tid,
      productType: "session_booking",
      trainerId: tid,
      expectedPrice,
      preQuoteAmount,
      promoDiscountAmount,
      promoSponsorType,
      walletAvailable,
      user: user as Record<string, unknown>,
    });

  const { quote: confirmFetchedQuote, quoteLoading: confirmQuoteLoading } =
    useSessionPricingQuote({
      enabled: visible && step === "confirm" && !!tid && !pricingQuote,
      productType: "session_booking",
      trainerId: tid,
      expectedPrice,
      preQuoteAmount,
      promoDiscountAmount,
      promoSponsorType,
      walletAvailable,
      user: user as Record<string, unknown>,
    });

  useEffect(() => {
    if (!confirmFetchedQuote || pricingQuote) return;
    setPricingQuote(confirmFetchedQuote);
    if (chargingPrice <= 0 || chargingPrice === payableAmount) {
      setChargingPrice(confirmFetchedQuote.chargeTotalCents / 100);
    }
  }, [confirmFetchedQuote, pricingQuote, chargingPrice, payableAmount]);

  useEffect(() => {
    setPricingQuote(null);
    setQuoteId(undefined);
  }, [promoDiscountAmount, promoSponsorType]);




  /** Close the sheet and open the re-consent gate before any card charge. Fails open — the API still gates. */
  const blockedByLegalReconsent = useCallback(async () => {
    const legal = await fetchLegalAcceptanceStatus();
    if (!legal?.needs_reconsent) return false;
    onDismiss();
    emitLegalRecheck(legal.pending_slugs);
    return true;
  }, [onDismiss]);

  const goNext = useCallback(() => {
    const i = scheduledStepIndex(step);
    void (async () => {
      setStepTransitioning(true);
      try {
      if (step === "datetime") {
        setSelectionError(null);
        if (!selectedStart) {
          setSelectionError(t("scheduledBooking.alerts.selectTimeBody"));
          return;
        }
        if (tid) track("slot_selected", { trainer_id: tid, props: { start: selectedStartIso } });
        if (!availableDurations.length) {
          setSelectionError(t("scheduledBooking.alerts.noDurationsBody"));
          return;
        }
        const slotOk = await validateCurrentSlot();
        if (!slotOk.ok) {
          handleSlotUnavailable(slotOk.message);
          return;
        }
      }
      if (step === "promo" && !(await settlePromo())) return;
      if (step === "clips" && (await blockedByLegalReconsent())) return;
      if (step === "clips" && tid) {
        track("checkout_started", {
          trainer_id: tid,
          props: { start: selectedStartIso, amount: payableAmount },
        });
      }
      if (step === "clips") {
        const skipPayment =
          hourlyRate <= 0 || expectedPrice <= 0 || payableAmount <= 0;
        if (skipPayment) {
          const slotOk = await validateCurrentSlot();
          if (!slotOk.ok) {
            handleSlotUnavailable(slotOk.message);
            return;
          }
          setChargingPrice(0);
          setStep("confirm");
          return;
        }
        const nextStep = SCHEDULED_WIZARD_STEPS[scheduledStepIndex(step) + 1];
        if (nextStep === "payment") {
          const slotOk = await validateCurrentSlot();
          if (!slotOk.ok) {
            handleSlotUnavailable(slotOk.message);
            return;
          }
          const quoteTotal = chargeTotalDollars(pricingQuote) ?? payableAmount;
          // Release the transition lock while the wallet Alert is up (Modal + Alert race on iOS).
          setStepTransitioning(false);
          const ok = await confirmProceedToPaymentIfWalletShort(quoteTotal, (shortfall) => {
            navigateToWalletTopUp(shortfall);
          });
          if (!ok) return;
          setStepTransitioning(true);
          const held = await reserveCurrentSlot();
          if (!held) {
            showBanner(
              t("scheduledBooking.alerts.holdFailedBody", {
                defaultValue: "That slot may have just been taken. Pick another time and try again.",
              })
            );
            return;
          }
          setStep("payment");
          return;
        }
      }
      if (i < SCHEDULED_WIZARD_STEPS.length - 1) setStep(SCHEDULED_WIZARD_STEPS[i + 1]!);
      } finally {
        setStepTransitioning(false);
      }
    })();
  }, [
    step,
    selectedStart,
    availableDurations.length,
    settlePromo,
    hourlyRate,
    expectedPrice,
    payableAmount,
    pricingQuote,
    validateCurrentSlot,
    handleSlotUnavailable,
    reserveCurrentSlot,
    blockedByLegalReconsent,
    t,
    tid,
    selectedStartIso,
  ]);

  const skipPromo = useCallback(() => {
    dropUnappliedPromo();
    setStep(SCHEDULED_WIZARD_STEPS[scheduledStepIndex("promo") + 1]!);
  }, [dropUnappliedPromo]);

  const goBack = useCallback(() => {
    const i = scheduledStepIndex(step);
    if (i <= 0) {
      onDismiss();
      return;
    }
    setStep(SCHEDULED_WIZARD_STEPS[i - 1]!);
  }, [step, onDismiss]);

  const submitMutation = useMutation({
    mutationFn: async (vars?: { packageCreditId?: string }) => {
      assertOnlineForMoney();
      if (!tid || !selectedStart || !sessionEnd) throw new Error("Missing session time.");
      const from = toHHmm(selectedStart);
      const to = toHHmm(sessionEnd);

      const slotCheck = await validateSlotRange({
        trainerId: tid,
        bookedDateIso,
        traineeTimeZone: traineeTz,
        from,
        to,
      });
      if (slotCheck.isAvailable === false) {
        throw new Error(
          slotCheck.message ??
            "This time is no longer available. Please choose a different slot."
        );
      }

      const bookPayload: Parameters<typeof bookScheduledSession>[0] = {
        trainer_id: tid,
        status: "booked",
        booked_date: bookedDateIso,
        session_start_time: from,
        session_end_time: to,
        charging_price: expectedPrice,
        time_zone: traineeTz,
      };
      if (vars?.packageCreditId) {
        bookPayload.payment_method = "package";
        bookPayload.package_credit_id = vars.packageCreditId;
      } else {
        if (couponCode.trim()) bookPayload.coupon_code = couponCode.trim();
        if (quoteId) bookPayload.quote_id = quoteId;
        if (paymentIntentId) bookPayload.payment_intent_id = paymentIntentId;
      }
      if (
        !vars?.packageCreditId &&
        chargingPrice > 0 &&
        (paymentMethod === "wallet" || paymentMethod === "mixed")
      ) {
        const pinToken = await resolvePinSessionTokenForSubmit(pinSessionToken);
        const pinErr = validateWalletPinBeforeSubmit({
          paymentMethod,
          chargingPrice,
          walletAmount,
          pinSet: walletBalance?.pinSet,
          pinSessionToken: pinToken,
        });
        if (pinErr) throw new Error(pinErr);
        bookPayload.payment_method = paymentMethod;
        if (paymentMethod === "mixed") {
          bookPayload.wallet_amount = walletAmount ?? 0;
        }
        if (pinToken) bookPayload.pin_session_token = pinToken;
      }

      const bookingInfo = await bookScheduledSession(bookPayload);

      const { lessonId } = parseInstantBookingMeta({ data: bookingInfo });
      if (lessonId && selectedClipIds.length > 0) {
        try {
          await addTraineeClipsToBookedSession(lessonId, selectedClipIds);
        } catch (e: unknown) {
          const err = e as { response?: { data?: { message?: string } }; message?: string };
          const msg = err?.response?.data?.message ?? err?.message ?? "Clips could not be linked.";
          showBanner(
            `${msg} You can still continue; add clips from the session later if needed.`,
            "info"
          );
        }
      }

      const traineeName = String(
        (user as Record<string, unknown>)?.fullname ??
          (user as Record<string, unknown>)?.fullName ??
          "An Enthusiast"
      );
      emitNotification({
        title: NOTIFICATION_TITLES.newBookingRequest,
        description: `${traineeName} requested a scheduled session with you.`,
        receiverId: tid,
        type: NOTIFICATION_TYPES.TRANSCATIONAL,
        bookingInfo: {
          ...(typeof bookingInfo === "object" && bookingInfo ? bookingInfo : {}),
          trainer_id: tid,
          kind: "booking_created",
          audience: "trainer",
        },
      });

      return { bookingInfo, lessonId };
    },
    onSuccess: (result) => {
      void clearPendingPayment("scheduled");
      void queryClient.invalidateQueries({ queryKey: queryKeys.packages.all });
      const bookingInfo = result?.bookingInfo;
      const lessonId = result?.lessonId;
      if (lessonId && bookingInfo && typeof bookingInfo === "object") {
        upsertSessionInQueryCaches(queryClient, {
          ...(bookingInfo as Record<string, unknown>),
          _id: lessonId,
          status: (bookingInfo as Record<string, unknown>).status ?? "booked",
        });
      } else {
        void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.upcoming });
      }
      pushLocalToast({
        title: t("scheduledBooking.requestSentTitle"),
        description: t("scheduledBooking.requestSentBody"),
        persistInInbox: true,
        type: NOTIFICATION_TYPES.TRANSCATIONAL,
      });
      const startJs = selectedStart?.toJSDate();
      if (startJs) {
        setBooked({
          startsAt: startJs,
          endsAt: sessionEnd?.toJSDate(),
          summary: sessionTimeSummary,
          durationMinutes,
        });
      } else {
        onBooked?.();
        onDismiss();
      }
    },
    onError: (err: unknown) => {
      if ((err as { isLegalReconsent?: boolean })?.isLegalReconsent) {
        // Backend refunds any prepaid card on this 409 — never retry with that intent.
        void clearPendingPayment("scheduled");
        setPaymentIntentId(null);
        onDismiss();
        resetWizard();
        pushLocalToast({
          title: t("scheduledBooking.alerts.legalReconsentTitle"),
          description: t("scheduledBooking.alerts.legalReconsentBody"),
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
        });
        return;
      }
      const msg = getApiErrorMessage(err, t("scheduledBooking.alerts.bookingFailedBody"));
      const paid =
        Boolean(paymentIntentId) ||
        paymentMethod === "wallet" ||
        paymentMethod === "mixed";
      if (paid && isSlotConflictMessage(msg)) {
        handleSlotUnavailable(msg, {
          titleKey: "scheduledBooking.alerts.bookingFailedPaidTitle",
          bodyKey: "scheduledBooking.alerts.bookingFailedPaidBody",
        });
        return;
      }
      showBanner(msg);
    },
  });

  const handleSubmit = useCallback(() => {
    if (!bookability.ok || hourlyRate <= 0) {
      showBanner(
        bookability.message ||
          "This expert needs to finish their profile before you can book."
      );
      return;
    }
    if (!validateCoupon()) return;
    const requiresPayment = hourlyRate > 0 && expectedPrice > 0;
    const promoMadeFree = requiresPayment && chargingPrice === 0 && !paymentIntentId;
    if (
      requiresPayment &&
      !paymentIntentId &&
      !promoMadeFree &&
      paymentMethod !== "wallet" &&
      paymentMethod !== "mixed"
    ) {
      if (payableAmount > 0) {
        showBanner(t("scheduledBooking.alerts.paymentRequiredBody"));
        return;
      }
    }
    if (!requireOnlineForMoney()) return;
    submitMutation.mutate({});
  }, [
    bookability,
    validateCoupon,
    submitMutation,
    hourlyRate,
    expectedPrice,
    paymentIntentId,
    chargingPrice,
    payableAmount,
    paymentMethod,
    t,
  ]);

  const packageCredit = usePackageCreditFor(tid || undefined, durationMinutes, visible);
  const submitWithPackage = useCallback(() => {
    if (!packageCredit || !requireOnlineForMoney()) return;
    void (async () => {
      const held = await reserveCurrentSlot();
      if (!held) {
        showBanner(
          t("scheduledBooking.alerts.holdFailedBody", {
            defaultValue: "That slot may have just been taken. Pick another time and try again.",
          })
        );
        return;
      }
      submitMutation.mutate({ packageCreditId: packageCredit._id });
    })();
  }, [packageCredit, reserveCurrentSlot, submitMutation, t]);

  useEffect(() => {
    // Once booked the slot is ours, so re-validating it would wrongly report it as taken.
    if (!visible || step !== "confirm" || booked) return;
    void (async () => {
      const slotOk = await validateCurrentSlot();
      if (!slotOk.ok) handleSlotUnavailable(slotOk.message);
    })();
  }, [visible, step, booked, validateCurrentSlot, handleSlotUnavailable]);

  const trainerTimeLabel = useMemo(() => {
    if (!selectedStart || !trainerTimezone) return null;
    return selectedStart.setZone(trainerTimezone).toFormat("h:mm a (ZZZZ)");
  }, [selectedStart, trainerTimezone]);

  const sessionTimeSummary = useMemo(() => {
    if (!selectedStart || !sessionEnd) return "";
    return `${selectedStart.toFormat("ccc, MMM d")} · ${formatDisplayTime(selectedStart)} – ${formatDisplayTime(sessionEnd)}`;
  }, [selectedStart, sessionEnd]);

  const addBookedToCalendar = useCallback(async () => {
    if (!booked) return;
    await addEventToCalendar({
      title: `NetQwix session with ${tname}`,
      startsAt: booked.startsAt,
      endsAt: booked.endsAt,
      durationMinutes: booked.durationMinutes,
      description: t("scheduledBooking.calendarDescription"),
      timeZone: traineeTz,
    });
  }, [booked, tname, t, traineeTz]);

  /** Close the confirmation; the wizard state resets when the modal hides. */
  const finishBooked = useCallback(
    (openSessions: boolean) => {
      if (openSessions) onBooked?.();
      onDismiss();
    },
    [onBooked, onDismiss]
  );

  const applySmartSuggestion = useCallback(
    (suggestion: SmartScheduleSuggestion) => {
      void (async () => {
        const dateIso = resolveSuggestionDateIso(suggestion.day, traineeTz);
        if (!dateIso) {
          showBanner(t("scheduledBooking.datetime.suggestionInvalidBody"), "info");
          return;
        }
        const dt = parseSlotTimeOnDate(dateIso, suggestion.time, traineeTz);
        if (!dt) {
          showBanner(t("scheduledBooking.datetime.suggestionInvalidBody"), "info");
          return;
        }
        const minStart = DateTime.now()
          .setZone(traineeTz)
          .plus({ minutes: SCHEDULED_MIN_LEAD_TIME_MINUTES });
        if (dt < minStart) {
          showBanner(
            t("scheduledBooking.datetime.suggestionTooSoonBody", {
              hours: SCHEDULED_MIN_LEAD_TIME_MINUTES / 60,
            }),
            "info"
          );
          return;
        }
        if (!tid) return;
        const probeEnd = dt.plus({ minutes: durationMinutes });
        const slotCheck = await validateSlotRange({
          trainerId: tid,
          bookedDateIso: dateIso,
          traineeTimeZone: traineeTz,
          from: toHHmm(dt),
          to: toHHmm(probeEnd),
        });
        if (slotCheck.isAvailable === false) {
          showBanner(
            slotCheck.message ?? t("scheduledBooking.alerts.suggestionUnavailableBody"),
            "info"
          );
          return;
        }
        setSelectedDate(dateIso);
        setSelectedStartIso(dt.toISO());
      })();
    },
    [traineeTz, t, tid, durationMinutes]
  );

  return {
    step,
    stepNum: scheduledStepIndex(step) + 1,
    totalSteps: SCHEDULED_WIZARD_STEPS.length,
    bannerMessage,
    bannerTone,
    dismissBanner: () => setBannerMessage(null),
    selectionError,
    trainer,
    trainerName: tname,
    traineeTz,
    trainerTimezone,
    trainerTimeLabel,
    bookedDateIso,
    selectedDate,
    setSelectedDate: (iso: string) => {
      setSelectedDate(iso);
      setSelectedStartIso(null);
    },
    dayAvailabilityQuery,
    startCandidates,
    occupiedChips,
    selectedStartIso,
    setSelectedStartIso,
    selectedStart,
    sessionEnd,
    sessionTimeSummary,
    booked,
    addBookedToCalendar,
    finishBooked,
    durationMinutes,
    setDurationMinutes,
    selectedClipIds,
    toggleClip,
    clipsQuery,
    flatClips,
    selectedClips,
    expectedPrice,
    payableAmount,
    hourlyRate,
    couponCode,
    setCouponCode,
    couponError,
    setCouponError,
    promoValidating,
    promoResult,
    promoDiscountAmount,
    promoLabel,
    promoSponsorType,
    handleApplyPromo,
    handleRemovePromo,
    visiblePromos,
    goNext,
    skipPromo,
    goBack,
    stepTransitioning,
    returnToDateTime,
    advanceFromPayment,
    handlePaymentComplete,
    handleSubmit,
    packageCredit,
    submitWithPackage,
    submitIsPending: submitMutation.isPending,
    userStripeId,
    paymentIntentId,
    chargingPrice,
    pricingQuote,
    durationPreviewQuote,
    durationQuoteLoading,
    confirmQuoteLoading,
    smartScheduleSuggestions: smartScheduleQuery.data?.suggestions ?? [],
    smartScheduleLoading: smartScheduleQuery.isLoading,
    availableDurations,
    durationsForPicker,
    trainerId: tid,
    applySmartSuggestion,
    parseSlotTimeOnDate: (label: string) => parseSlotTimeOnDate(bookedDateIso, label, traineeTz),
    paymentMethod,
    walletAmount,
    holdExpiresAt,
    /** Re-holds the slot if under 60 seconds remain on the current hold. */
    renewHoldIfNeeded: useCallback(async (): Promise<boolean> => {
      if (!holdExpiresAt) return true; // no hold tracking → assume ok
      const secsLeft = (holdExpiresAt - Date.now()) / 1000;
      if (secsLeft > 60) return true;
      return reserveCurrentSlot();
    }, [holdExpiresAt, reserveCurrentSlot]),
  };
}
