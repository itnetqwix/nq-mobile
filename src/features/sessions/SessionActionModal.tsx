import { useQuery, useQueryClient } from "@tanstack/react-query";
import { showResult } from "../../lib/ui/resultPopup";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notify } from "../../lib/ui/notify";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppText, Button, CloseButton, Pill } from "../../components/ui";
import { AccountType } from "../../constants/accountType";
import { useAuth } from "../auth/context/AuthContext";
import { DateTime } from "luxon";
import {
  fetchCancelQuote,
  fetchSessionDetail,
  respondReschedule,
  updateBookedSessionStatus,
} from "../home/api/homeApi";
import { getPendingRescheduleRequest, getRescheduleInfo } from "../../lib/sessions/reschedule";
import { RescheduleSessionSheet } from "./components/RescheduleSessionSheet";
import { FLAGS, useFeatureFlag } from "../../lib/featureFlags";
import { formatExtensionBreakdownLine } from "../payments/extensionHistory";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import {
  cancelSessionListQueries,
  invalidateSessionsNow,
  patchSessionInQueryCaches,
  removeSessionFromQueryCaches,
  upsertSessionInQueryCaches,
} from "../../lib/queryInvalidation";
import {
  enqueueOfflineSessionStatusUpdate,
  isNetworkRequestError,
} from "./offlineBookingActionQueue";
import { queryKeys } from "../../lib/queryKeys";
import {
  canEnterLesson,
  canJoinSession,
  canPromptEarlySessionEnd,
  countOverlappingPendingSessions,
  formatSessionWhen,
  getBookedWindowEnd,
  getJoinDisabledReason,
  getOtherParty,
  getSessionEnd,
  getSessionOutcomeI18nKey,
  getSessionStart,
  isInstantLesson,
  isPendingBooking,
  isSessionTerminalForUI,
  normalizeSessionStatus,
  shouldShowRejoin,
  meetingParamsForSession,
} from "../../lib/sessions/sessionUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getRefundReasonI18nKey } from "../../lib/sessions/refundReasonLabels";
import { navigationRef } from "../../navigation/navigationRef";
import { addSessionToCalendar } from "../../lib/calendar/addToCalendar";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { space, useThemeColors } from "../../theme";
import { BookingDetailsModal } from "./components/BookingDetailsModal";
import { RatingsModal } from "../calling/components/RatingsModal";
import { formatDualTimezoneLine } from "../../lib/sessions/formatDualTimezone";
import {
  getViewerRatingSummary,
  hasViewerRated,
  optimisticViewerRatingsPatch,
} from "../../lib/sessions/sessionRatingUtils";
import { markSessionRatingShown } from "../calling/postSessionRatingStore";
import { formatEscrowStatusLabel, formatRefundStatusLabel } from "../../lib/payments/paymentStatusLabels";
import { formatRefundTransferLabel } from "../../lib/sessions/refundTransferLabel";
import { InstantLessonSessionActions } from "../instant-lesson/components/InstantLessonSessionActions";
import { SessionEarlyEndActions } from "./components/SessionEarlyEndActions";
import {
  CancellationPolicyNote,
  SessionCancellationSummary,
} from "./components/SessionCancellationInfo";
import {
  describeCancelOutcome,
  describeCancellationTiers,
  describeCoachPenalty,
  describeRefundWindow,
  refundDestinationLabel,
} from "../../lib/sessions/cancellationPolicy";
import { fetchSessionJoinReadiness } from "../calling/sessionLiveApi";
import { fetchSessionHandoffSummary } from "../calling/sessionLiveApi";
import { SessionGamePlanModal } from "../calling/components/SessionGamePlanModal";
import { LockerViewerModal } from "../dashboard/components/locker/LockerViewerModal";
import { Icon } from "@/components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActionList,
  DetailLine,
  DetailSection,
  SessionHero,
  type SessionAction,
} from "./components/SessionDetailParts";
import {
  resolveSessionGamePlanViewer,
  sessionPartyIds,
  type GamePlanViewerPayload,
} from "./lib/sessionGamePlanAccess";
import { useStyles } from "./sessionActionStyles";

type Props = {
  visible: boolean;
  session: any | null;
  onClose: () => void;
  onSessionUpdated?: (session: any) => void;
  /** Open straight into the cancel confirm (card "Cancel" pill). */
  intent?: "cancel" | null;
};

export function SessionActionModal({ visible, session, onClose, onSessionUpdated, intent }: Props) {
  // Confirm/decline notifications are owned by the backend booking emitters —
  // this modal must not call useNotifications (kept as a hard non-dependency).
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { accountType } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"confirm" | "decline" | "cancel" | null>(null);
  const [localSession, setLocalSession] = useState<any | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const [gamePlanViewer, setGamePlanViewer] = useState<GamePlanViewerPayload | null>(null);
  const [gamePlanEditOpen, setGamePlanEditOpen] = useState(false);
  const [gamePlanBusy, setGamePlanBusy] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const rescheduleOn = useFeatureFlag(FLAGS.reschedule);
  const [rescheduleBusy, setRescheduleBusy] = useState<"accept" | "decline" | "withdraw" | null>(null);

  useEffect(() => {
    setLocalSession(session);
  }, [session]);

  const viewSession = localSession ?? session;

  const isTrainer = accountType === AccountType.TRAINER;
  const sessionId = String(viewSession?._id ?? viewSession?.id ?? "");

  useEffect(() => {
    if (!visible || !sessionId) return;
    let cancelled = false;
    void fetchSessionDetail(sessionId)
      .then((data) => {
        if (cancelled || !data?.session) return;
        setLocalSession((prev: any) => {
          const base = prev ?? session;
          const merged = {
            ...base,
            ...data.session,
            trainer_info: data.trainer
              ? { ...base?.trainer_info, ...data.trainer }
              : base?.trainer_info,
            trainee_info: data.trainee
              ? { ...base?.trainee_info, ...data.trainee }
              : base?.trainee_info,
            _escrow: data.escrow,
            _refund: data.refund,
            _cancellation: data.cancellation ?? null,
            _cancellation_policy: data.cancellation_policy ?? null,
            _extension_breakdown: data.extension_breakdown,
            payment_summary: data.payment_summary,
            reschedule: data.reschedule ?? base?.reschedule ?? null,
          };
          // Stale detail must not undo a local confirm/decline.
          const prevStatus = normalizeSessionStatus(base?.status);
          const nextStatus = normalizeSessionStatus(merged.status);
          if (
            (prevStatus === "confirmed" || prevStatus === "cancelled") &&
            nextStatus === "booked"
          ) {
            merged.status = base.status;
          }
          return merged;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, sessionId, session]);
  const status = normalizeSessionStatus(viewSession?.status);
  const pending = isPendingBooking(viewSession);
  const completed = status === "completed";
  const terminal = viewSession ? isSessionTerminalForUI(viewSession) : false;
  const instant = isInstantLesson(viewSession);
  const confirmPastStart = useMemo(() => {
    if (!viewSession || !pending || instant || terminal) return false;
    const start = getSessionStart(viewSession);
    return !!start && start.getTime() <= Date.now();
  }, [viewSession, pending, instant, terminal]);
  const confirmedUpcoming = useMemo(() => {
    if (!viewSession || instant || terminal || status !== "confirmed") return false;
    const start = getSessionStart(viewSession);
    return !!start && start.getTime() > Date.now();
  }, [viewSession, instant, terminal, status]);
  const traineeCanCancelConfirmed = confirmedUpcoming && !isTrainer;
  const coachCanCancelConfirmed = confirmedUpcoming && isTrainer;

  const cancelQuoteQ = useQuery({
    queryKey: queryKeys.sessions.cancelQuote(sessionId),
    queryFn: () => fetchCancelQuote(sessionId),
    enabled: visible && !!sessionId && !instant && (confirmedUpcoming || (pending && !terminal)),
    staleTime: 30_000,
  });
  const refundWindowLine =
    !isTrainer && cancelQuoteQ.data ? describeRefundWindow(t, cancelQuoteQ.data) : null;

  const { trainerId: planTrainerId, traineeId: planTraineeId } = useMemo(
    () => sessionPartyIds(viewSession),
    [viewSession]
  );

  const handoffQ = useQuery({
    queryKey: queryKeys.sessions.handoff(sessionId),
    queryFn: () => fetchSessionHandoffSummary(sessionId),
    enabled: visible && completed && !!sessionId,
    staleTime: 30_000,
  });

  const gamePlanStatus = handoffQ.data?.game_plan_status ?? "none";
  const gamePlanTitle = handoffQ.data?.game_plan_title;
  const showGamePlanActions =
    completed &&
    !terminal &&
    (gamePlanStatus === "available" ||
      gamePlanStatus === "pending" ||
      (isTrainer && gamePlanStatus !== "none"));

  const openGamePlanViewer = useCallback(async () => {
    if (!sessionId || !planTrainerId || !planTraineeId) {
      Alert.alert(t("sessions.actionModal.viewGamePlan"), t("sessions.actionModal.gamePlanMissing"));
      return;
    }
    setGamePlanBusy(true);
    try {
      const payload = await resolveSessionGamePlanViewer({
        sessionId,
        trainerId: planTrainerId,
        traineeId: planTraineeId,
        fallbackTitle: gamePlanTitle ?? undefined,
      });
      if (!payload) {
        Alert.alert(
          t("sessions.actionModal.viewGamePlan"),
          gamePlanStatus === "pending"
            ? t("sessions.actionModal.gamePlanPending")
            : t("sessions.actionModal.gamePlanUnavailable")
        );
        return;
      }
      setGamePlanViewer(payload);
    } catch (e: unknown) {
      Alert.alert(
        t("sessions.actionModal.viewGamePlan"),
        t("sessions.actionModal.gamePlanLoadFailed")
      );
    } finally {
      setGamePlanBusy(false);
    }
  }, [sessionId, planTrainerId, planTraineeId, gamePlanTitle, gamePlanStatus]);

  useQuery({
    queryKey: queryKeys.sessions.joinReadiness(sessionId),
    queryFn: () => fetchSessionJoinReadiness(sessionId, { refreshIce: true }),
    enabled: visible && !!sessionId && instant,
    staleTime: 15_000,
  });
  const outcomeKey = viewSession ? getSessionOutcomeI18nKey(viewSession) : null;
  const outcomeLabel = outcomeKey ? t(outcomeKey as any) : null;
  const refundReasonKey = getRefundReasonI18nKey(
    viewSession?._refund?.reason ?? viewSession?.refund_reason
  );
  const refundReasonLabel = refundReasonKey
    ? t(refundReasonKey as any)
    : viewSession?._refund?.reason_label ?? viewSession?.refund_reason_label ?? null;
  const viewerRated = hasViewerRated(viewSession, isTrainer);
  const ratingSummary = getViewerRatingSummary(viewSession, isTrainer);
  const refundTransferLabel = formatRefundTransferLabel(
    viewSession?._refund?.transfer ?? viewSession?.refund_transfer
  );
  const escrowStatusLabel = formatEscrowStatusLabel(
    viewSession?._escrow?.status ?? viewSession?.escrow_status
  );
  const refundStatusLabel = formatRefundStatusLabel(
    viewSession?._refund?.status ?? viewSession?.refund_status,
    refundTransferLabel
  );
  const other = getOtherParty(viewSession, isTrainer);
  const otherName = other?.fullname || other?.fullName || (isTrainer ? t("sessions.actionModal.trainee") : t("sessions.actionModal.coach"));
  const { dateLabel, timeLabel } = formatSessionWhen(viewSession);
  const durationLabel = useMemo(() => {
    const mins = Number(viewSession?.duration ?? viewSession?.lesson_duration);
    if (Number.isFinite(mins) && mins > 0) {
      return t("sessions.actionModal.durationMinutes", {
        count: mins,
        defaultValue: "{{count}} Minutes",
      });
    }
    const start = getSessionStart(viewSession);
    const end = getSessionEnd(viewSession) ?? getBookedWindowEnd(viewSession);
    if (start && end) {
      const d = Math.round((end.getTime() - start.getTime()) / 60000);
      if (d > 0) {
        return t("sessions.actionModal.durationMinutes", {
          count: d,
          defaultValue: "{{count}} Minutes",
        });
      }
    }
    return t("sessions.actionModal.durationUnknown", { defaultValue: "—" });
  }, [viewSession, t]);
  const dateTimeSummary = [dateLabel, timeLabel].filter(Boolean).join(", ") || dateLabel;
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const coachTz =
    viewSession?.trainer_info?.extraInfo?.availabilityInfo?.timeZone ||
    viewSession?.trainer_info?.time_zone ||
    viewSession?.trainer_timezone;
  const dualTz = formatDualTimezoneLine(
    viewSession?.start_time || viewSession?.booked_date,
    coachTz,
    viewerTz
  );
  const requestedLabel = viewSession?.requested_at || viewSession?.createdAt
    ? new Date(viewSession.requested_at || viewSession.createdAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : null;
  const price =
    viewSession?.charging_price != null
      ? `$${Number(viewSession.charging_price).toFixed(2)}`
      : viewSession?.amount != null
        ? `$${Number(viewSession.amount).toFixed(2)}`
        : null;

  const [joinHint, setJoinHint] = useState("");

  const joinEnabled = useMemo(
    () => (viewSession && !completed && !terminal ? canEnterLesson(viewSession) : false),
    [viewSession, completed, terminal]
  );
  const showEarlyEnd = useMemo(
    () =>
      viewSession && !pending && !terminal
        ? canPromptEarlySessionEnd(viewSession, isTrainer)
        : false,
    [viewSession, pending, terminal, isTrainer]
  );
  const isRejoin = useMemo(
    () =>
      viewSession && joinEnabled && !completed
        ? shouldShowRejoin(viewSession)
        : false,
    [viewSession, joinEnabled, completed]
  );

  const openReportIssue = useCallback(() => {
    onClose();
    if (!navigationRef.isReady()) return;
    navigationRef.navigate("Main", {
      screen: "Tabs",
      params: {
        screen: "Home",
        params: {
          screen: "ShellSurface",
          params: { surfaceId: "reportIssue", sessionId },
        },
      },
    } as never);
  }, [onClose, sessionId]);

  useEffect(() => {
    if (!viewSession) return;
    const tick = () => {
      if (canJoinSession(viewSession)) setJoinHint("");
      else setJoinHint(getJoinDisabledReason(viewSession));
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [viewSession]);

  const invalidateSessionsCache = useCallback(async () => {
    invalidateSessionsNow(queryClient);
    await queryClient.invalidateQueries({ queryKey: queryKeys.presence.onlineUsers });
  }, [queryClient]);

  const handleConfirm = useCallback(async () => {
    if (!sessionId || !viewSession) return;
    const start = getSessionStart(viewSession);
    if (start && start.getTime() <= Date.now()) {
      Alert.alert(
        t("sessions.actionModal.confirmFailedTitle"),
        "This session can no longer be confirmed because the start time has passed."
      );
      return;
    }
    const siblings =
      queryClient.getQueryData<any[]>(queryKeys.sessions.upcoming) ??
      queryClient.getQueryData<any[]>(queryKeys.sessions.list("booked")) ??
      [];
    const overlapN = countOverlappingPendingSessions(viewSession, siblings);
    if (overlapN > 0) {
      const ok = await new Promise<boolean>((resolve) => {
        Alert.alert(
          t("sessions.actionModal.confirmSession"),
          t("sessions.actionModal.overlapConfirmBody", {
            count: overlapN,
          }),
          [
            {
              text: t("common.cancel"),
              style: "cancel",
              onPress: () => resolve(false),
            },
            {
              text: t("common.continue"),
              onPress: () => resolve(true),
            },
          ]
        );
      });
      if (!ok) return;
    }
    setBusy("confirm");
    const priorStatus = viewSession?.status;
    const optimistic = { ...viewSession, status: "confirmed" };
    setLocalSession(optimistic);
    await cancelSessionListQueries(queryClient);
    patchSessionInQueryCaches(queryClient, sessionId, { status: "confirmed" });
    try {
      await updateBookedSessionStatus(sessionId, "confirmed");
      onSessionUpdated?.(optimistic);
      // Backend emitBookingStatusUpdated already notifies the trainee.
      await invalidateSessionsCache();
      onClose();
      showResult("success", t("decisions.bookingConfirmed"));
    } catch (e: unknown) {
      if (priorStatus) {
        setLocalSession(viewSession);
        patchSessionInQueryCaches(queryClient, sessionId, { status: priorStatus });
      }
      if ((e as { isLegalReconsent?: boolean })?.isLegalReconsent) {
        // Close so the re-consent gate (a separate Modal) can present on iOS.
        onClose();
      } else if (isNetworkRequestError(e)) {
        await enqueueOfflineSessionStatusUpdate(sessionId, "confirmed");
        Alert.alert(
          t("sessions.offlineTitle"),
          t("sessions.actionModal.offlineConfirmBody")
        );
      } else {
        const msg = getApiErrorMessage(e, t("sessions.actionModal.confirmFailed"));
        Alert.alert(t("sessions.actionModal.confirmFailedTitle"), msg);
      }
    } finally {
      setBusy(null);
    }
  }, [
    sessionId,
    viewSession,
    invalidateSessionsCache,
    onSessionUpdated,
    onClose,
    queryClient,
    t,
  ]);

  const handleDecline = useCallback(() => {
    if (!sessionId) return;
    Alert.alert(
      t("sessions.actionModal.declineTitle"),
      cancelQuoteQ.data
        ? t("sessions.declineBodyTo", {
            to: refundDestinationLabel(t, cancelQuoteQ.data.refund_destination, "their"),
          })
        : t("sessions.actionModal.declineBody"),
      [
        { text: t("sessions.actionModal.keep"), style: "cancel" },
        {
          text: t("sessions.actionModal.decline"),
          style: "destructive",
          onPress: async () => {
            setBusy("decline");
            const priorStatus = viewSession?.status;
            const optimistic = { ...viewSession, status: "canceled" };
            setLocalSession(optimistic);
            await cancelSessionListQueries(queryClient);
            removeSessionFromQueryCaches(queryClient, sessionId);
            try {
              const res = await updateBookedSessionStatus(sessionId, "canceled");
              // Backend emitBookingStatusUpdated notifies trainee + trainer with role kinds.
              await invalidateSessionsCache();
              onSessionUpdated?.(optimistic);
              if (res.refund?.refunded === false) {
                Alert.alert(
                  t("sessions.actionModal.declinedRefundReviewTitle"),
                  t("sessions.actionModal.declinedRefundReviewBody")
                );
                onClose();
              } else {
                onClose();
                showResult("declined", t("decisions.bookingDeclined"));
              }
            } catch (e: unknown) {
              if (priorStatus && viewSession) {
                setLocalSession(viewSession);
                upsertSessionInQueryCaches(queryClient, {
                  ...viewSession,
                  status: priorStatus,
                });
              }
              if (isNetworkRequestError(e)) {
                await enqueueOfflineSessionStatusUpdate(sessionId, "canceled");
                Alert.alert(
                  t("sessions.offlineTitle"),
                  t("sessions.actionModal.offlineDeclineBody")
                );
              } else {
                const msg = e instanceof Error ? e.message : t("sessions.actionModal.declineFailed");
                Alert.alert(t("sessions.actionModal.declineFailedTitle"), msg);
              }
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [sessionId, viewSession, invalidateSessionsCache, onClose, onSessionUpdated, queryClient, t, cancelQuoteQ.data]);

  const handleConfirmedCancel: (notice?: string) => Promise<void> = useCallback(async (notice?: string) => {
    if (!sessionId) return;
    setBusy("cancel");
    let quote;
    try {
      quote = await fetchCancelQuote(sessionId);
    } catch (e: unknown) {
      Alert.alert(
        t("sessions.cancelBookingFailedTitle", { defaultValue: "Cancel failed" }),
        getApiErrorMessage(e, t("sessions.cancelBookingFailed", { defaultValue: "Could not cancel booking." }))
      );
      return;
    } finally {
      setBusy(null);
    }
    if (!quote?.allowed) {
      Alert.alert(
        t("sessions.cancelConfirmedTitle", { defaultValue: "Cancel this session?" }),
        quote?.blocked_reason ??
          t("sessions.cancelConfirmedBlocked", { defaultValue: "This session can no longer be cancelled." })
      );
      return;
    }
    const tiers = describeCancellationTiers(t, quote.tiers).join("\n");
    const outcome = describeCancelOutcome(t, quote);
    const refundWindow = describeRefundWindow(t, quote);
    const expectedPercent = quote.refund_percent;
    Alert.alert(
      notice
        ? t("sessions.refundPercentChangedTitle", { defaultValue: "Refund changed" })
        : t("sessions.cancelConfirmedTitle", { defaultValue: "Cancel this session?" }),
      [
        notice,
        refundWindow ? `${outcome}\n${refundWindow}` : outcome,
        `${t("sessions.cancelPolicyHeading", { defaultValue: "Cancellation policy:" })}\n${tiers}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: t("sessions.keepSession", { defaultValue: "Keep session" }), style: "cancel" },
        {
          text: t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" }),
          style: "destructive",
          onPress: async () => {
            setBusy("cancel");
            try {
              const res = await updateBookedSessionStatus(sessionId, "canceled", {
                expected_refund_percent: expectedPercent,
              });
              removeSessionFromQueryCaches(queryClient, sessionId);
              await invalidateSessionsCache();
              notify.success(
                res.refund?.refunded === false
                  ? t("sessions.cancelBookingRefundReviewBody")
                  : expectedPercent > 0
                    ? t("sessions.cancelBookingSuccessBody", {
                        defaultValue: "Your refund has been initiated. You can track it in Wallet → Activity.",
                      })
                    : t("sessions.cancelConfirmedNoRefundDone", { defaultValue: "Your session was cancelled." }),
                { durationMs: 4500 }
              );
              onClose();
            } catch (e: unknown) {
              const reason = (e as { response?: { data?: { reason_code?: string } } })?.response?.data
                ?.reason_code;
              if (reason === "REFUND_PERCENT_CHANGED" && !notice) {
                setBusy(null);
                void handleConfirmedCancel(
                  t("sessions.refundPercentChangedBody", {
                    defaultValue: "The refund window just moved. Here's the updated amount.",
                  })
                );
                return;
              }
              Alert.alert(
                t("sessions.cancelBookingFailedTitle", { defaultValue: "Cancel failed" }),
                getApiErrorMessage(e, t("sessions.cancelBookingFailed", { defaultValue: "Could not cancel booking." }))
              );
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [sessionId, invalidateSessionsCache, onClose, queryClient, t]);

  const handleCoachCancel = useCallback(() => {
    if (!sessionId) return;
    const penaltyLine = describeCoachPenalty(t, cancelQuoteQ.data?.coach_penalty);
    Alert.alert(
      t("sessions.coachCancelTitle", { defaultValue: "Cancel this confirmed session?" }),
      [
        t("sessions.coachCancelBody", {
          to: refundDestinationLabel(t, cancelQuoteQ.data?.refund_destination, "their"),
          defaultValue:
            "Your Enthusiast gets a full refund to {{to}}. You won't be paid for this session, and they'll be notified right away.",
        }),
        penaltyLine,
      ]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: t("sessions.keepSession", { defaultValue: "Keep session" }), style: "cancel" },
        {
          text: t("sessions.coachCancelCta", { defaultValue: "Cancel session" }),
          style: "destructive",
          onPress: async () => {
            setBusy("cancel");
            try {
              const res = await updateBookedSessionStatus(sessionId, "canceled");
              removeSessionFromQueryCaches(queryClient, sessionId);
              await invalidateSessionsCache();
              Alert.alert(
                t("sessions.cancelBookingSuccessTitle", { defaultValue: "Booking cancelled" }),
                res.refund?.refunded === false
                  ? t("sessions.actionModal.declinedRefundReviewBody")
                  : t("sessions.coachCancelSuccess", {
                      defaultValue: "Session cancelled. Your Enthusiast has been refunded.",
                    }),
                [{ text: t("common.ok", { defaultValue: "OK" }), onPress: onClose }]
              );
            } catch (e: unknown) {
              Alert.alert(
                t("sessions.cancelBookingFailedTitle", { defaultValue: "Cancel failed" }),
                getApiErrorMessage(e, t("sessions.cancelBookingFailed", { defaultValue: "Could not cancel booking." }))
              );
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [sessionId, cancelQuoteQ.data, invalidateSessionsCache, onClose, queryClient, t]);

  const handleTraineeCancel = useCallback(() => {
    if (!sessionId) return;
    Alert.alert(
      t("sessions.cancelBookingTitle", { defaultValue: "Cancel this booking?" }),
      cancelQuoteQ.data?.refund_destination
        ? t("sessions.cancelBookingBodyTo", {
            to: refundDestinationLabel(t, cancelQuoteQ.data.refund_destination),
          })
        : t("sessions.cancelBookingBody", {
            defaultValue:
              "Your Expert has not confirmed yet. Cancelling now releases the escrow hold and starts a full refund to your original payment method. Refunds usually appear within 5–10 business days.",
          }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" }),
          style: "destructive",
          onPress: async () => {
            setBusy("cancel");
            const priorStatus = viewSession?.status;
            await cancelSessionListQueries(queryClient);
            removeSessionFromQueryCaches(queryClient, sessionId);
            try {
              const res = await updateBookedSessionStatus(sessionId, "canceled");
              await invalidateSessionsCache();
              Alert.alert(
                t("sessions.cancelBookingSuccessTitle", { defaultValue: "Booking cancelled" }),
                res.refund?.refunded === false
                  ? t("sessions.cancelBookingRefundReviewBody")
                  : t("sessions.cancelBookingSuccessBody", {
                      defaultValue: "Your refund has been initiated. You can track it in Wallet → Activity.",
                    }),
                [{ text: t("common.ok", { defaultValue: "OK" }), onPress: onClose }]
              );
            } catch (e: unknown) {
              if (priorStatus && viewSession) {
                upsertSessionInQueryCaches(queryClient, {
                  ...viewSession,
                  status: priorStatus,
                });
              }
              if (isNetworkRequestError(e)) {
                await enqueueOfflineSessionStatusUpdate(sessionId, "canceled");
                Alert.alert(
                  t("sessions.offlineTitle", { defaultValue: "Offline" }),
                  t("sessions.offlineCancelBody", {
                    defaultValue: "You're offline: we'll cancel this booking when you're back online.",
                  })
                );
              } else {
                const msg =
                  e instanceof Error
                    ? e.message
                    : t("sessions.cancelBookingFailed", { defaultValue: "Could not cancel booking." });
                Alert.alert(
                  t("sessions.cancelBookingFailedTitle", { defaultValue: "Cancel failed" }),
                  msg
                );
              }
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [
    sessionId,
    viewSession,
    cancelQuoteQ.data,
    invalidateSessionsCache,
    onClose,
    queryClient,
    t,
  ]);

  // Card "Cancel" pill: show the confirm once per open; later status changes must not re-prompt.
  // iOS drops an Alert raised while the modal is still presenting, so wait for `onShow`.
  const intentHandledRef = useRef<string | null>(null);
  const [modalShown, setModalShown] = useState(false);
  useEffect(() => {
    if (!visible) {
      intentHandledRef.current = null;
      setModalShown(false);
      return;
    }
    if (!modalShown) return;
    if (intent !== "cancel" || isTrainer || instant || !sessionId) return;
    if (intentHandledRef.current === sessionId) return;
    intentHandledRef.current = sessionId;
    const open = pending && !terminal ? handleTraineeCancel : traineeCanCancelConfirmed ? handleConfirmedCancel : null;
    if (open) void open();
  }, [visible, modalShown, intent, sessionId, isTrainer, instant, pending, terminal, traineeCanCancelConfirmed, handleTraineeCancel, handleConfirmedCancel]);

  const runRescheduleAction = useCallback(
    async (action: "accept" | "decline" | "withdraw") => {
      if (!sessionId) return;
      setRescheduleBusy(action);
      try {
        await respondReschedule(sessionId, action);
        await invalidateSessionsCache();
        onClose();
        showResult(action === "accept" ? "success" : "declined", t(`decisions.reschedule_${action}`));
      } catch (e: unknown) {
        await invalidateSessionsCache();
        Alert.alert(t("sessions.reschedule.failedTitle"), getApiErrorMessage(e, t("sessions.reschedule.failed")));
      } finally {
        setRescheduleBusy(null);
      }
    },
    [sessionId, invalidateSessionsCache, onClose, t]
  );

  const handleRescheduleAction = useCallback(
    (action: "accept" | "decline" | "withdraw") => {
      if (action === "accept") {
        void runRescheduleAction(action);
        return;
      }
      Alert.alert(
        t(`sessions.reschedule.${action}ConfirmTitle`),
        t("sessions.reschedule.keepsOriginal"),
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: t(`sessions.reschedule.${action}Confirm`), style: "destructive", onPress: () => void runRescheduleAction(action) },
        ]
      );
    },
    [runRescheduleAction, t]
  );

  const handleJoin = useCallback(() => {
    if (!sessionId || !joinEnabled) return;
    onClose();
    void (async () => {
      try {
        const readiness = await fetchSessionJoinReadiness(sessionId, {
          refreshIce: true,
        });
        const canJoin =
          readiness?.can_join ?? readiness?.join_policy?.can_join ?? true;
        if (!canJoin) {
          const reason =
            readiness?.join_block_reason ??
            readiness?.join_policy?.block_reason ??
            readiness?.join_code ??
            readiness?.join_policy?.join_code ??
            "This session is not ready to join yet.";
          Alert.alert(t("sessions.actionModal.cannotJoinTitle"), reason);
          return;
        }
        if (navigationRef.isReady()) {
          navigationRef.navigate(
            "Meeting",
            meetingParamsForSession(viewSession, { refreshIce: true }) as never
          );
        }
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : t("sessions.actionModal.joinReadinessFailed");
        Alert.alert(t("sessions.actionModal.cannotJoinTitle"), msg);
      }
    })();
  }, [sessionId, joinEnabled, onClose, viewSession, t]);

  if (!viewSession) return null;

  const rescheduleInfo = !instant && !terminal && !completed ? getRescheduleInfo(viewSession) : null;
  const pendingReschedule = rescheduleInfo ? getPendingRescheduleRequest(viewSession) : null;
  const lastRescheduleNote =
    !isTrainer && !pendingReschedule && rescheduleInfo?.request?.status === "declined"
      ? t("sessions.reschedule.lastDeclined", { name: otherName })
      : !isTrainer && !pendingReschedule && rescheduleInfo?.request?.status === "expired"
        ? t("sessions.reschedule.lastExpired")
        : null;
  const statusLabel = pending
    ? t("sessions.actionModal.awaitingConfirmation")
    : status.charAt(0).toUpperCase() + status.slice(1);
  const statusTone = pending
    ? "warning"
    : status === "confirmed"
      ? "success"
      : status === "cancelled"
        ? "danger"
        : "info";

  const canConfirmRequest = isTrainer && pending && !instant && !terminal;
  const canAnswerInstant = isTrainer && pending && instant && !terminal;
  const showJoin = !terminal && !pending && !completed;
  const showRate = completed && !terminal && !viewerRated;
  const showJoinHint = !terminal && !joinEnabled && !!joinHint;
  const hasFooter = terminal || canConfirmRequest || canAnswerInstant || showJoin || showEarlyEnd || showRate;

  const refundExpectedBy = viewSession?._refund?.expected_by;
  const refundFailure =
    viewSession?._refund?.failure_reason || viewSession?._refund?.transfer?.failure_reason;
  const refundAmount = viewSession?._refund?.amount;
  const extraTransferLabel =
    refundTransferLabel && !refundStatusLabel?.includes(refundTransferLabel) ? refundTransferLabel : null;
  const hasRefund = !!(
    refundStatusLabel ||
    refundReasonLabel ||
    extraTransferLabel ||
    typeof refundAmount === "number" ||
    refundExpectedBy ||
    refundFailure
  );

  /** Everyday things you can do with the booking; the main action lives in the footer. */
  const actions: SessionAction[] = [];
  if (showGamePlanActions) {
    actions.push({
      key: "plan",
      icon: "document-text-outline",
      label: gamePlanTitle
        ? t("sessions.actionModal.viewGamePlanNamed", { title: gamePlanTitle })
        : t("sessions.actionModal.viewGamePlan"),
      busy: gamePlanBusy,
      onPress: () => void openGamePlanViewer(),
    });
    if (isTrainer && planTrainerId && planTraineeId) {
      actions.push({
        key: "editPlan",
        icon: "create-outline",
        label: t("sessions.actionModal.editGamePlan"),
        onPress: () => setGamePlanEditOpen(true),
      });
    }
  }
  if (!isTrainer && rescheduleOn && rescheduleInfo?.allowed) {
    actions.push({
      key: "reschedule",
      icon: "time-outline",
      label:
        rescheduleInfo.mode === "request"
          ? t("sessions.reschedule.ctaWithCount", { count: rescheduleInfo.count, max: rescheduleInfo.max })
          : t("sessions.reschedule.cta"),
      disabled: !!busy,
      onPress: () => setRescheduleOpen(true),
    });
  }
  if (!instant && !terminal && (pending || confirmedUpcoming) && viewSession?.start_time) {
    actions.push({
      key: "calendar",
      icon: "calendar-outline",
      label: t("sessions.addToCalendar", { defaultValue: "Add to calendar" }),
      onPress: () =>
        void addSessionToCalendar(String(viewSession._id ?? ""), {
          title: t("sessions.calendarTitle", {
            name: otherName,
            defaultValue: "NetQwix lesson with {{name}}",
          }),
          startsAt: viewSession.start_time,
          endsAt: viewSession.end_time || undefined,
          description: t("sessions.calendarDetails", {
            defaultValue: "Open NetQwix a few minutes before the start time to join.",
          }),
        }),
    });
  }
  if (!terminal) {
    actions.push({
      key: "details",
      icon: "information-circle-outline",
      label: t("sessions.actionModal.viewFullDetails"),
      onPress: () => setDetailsOpen(true),
    });
  }
  if (completed && !terminal) {
    actions.push({
      key: "report",
      icon: "flag-outline",
      label: t("sessions.actionModal.reportIssue"),
      onPress: openReportIssue,
    });
  }

  /** Cancelling sits apart from everything else so it isn't tapped by accident. */
  const traineeCanCancelPending = pending && !isTrainer && !instant && !terminal;
  const cancelLabel = (fallback: string) =>
    busy === "cancel" ? t("sessions.cancelling", { defaultValue: "Cancelling…" }) : fallback;
  const cancelActions: SessionAction[] = [];
  const addCancel = (key: string, label: string, onPress: () => void) =>
    cancelActions.push({
      key,
      icon: "close-circle-outline",
      label: cancelLabel(label),
      destructive: true,
      busy: busy === "cancel",
      disabled: !!busy,
      onPress,
    });
  if (traineeCanCancelPending) {
    addCancel("cancelPending", t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" }), handleTraineeCancel);
  }
  if (traineeCanCancelConfirmed) {
    addCancel("cancelConfirmed", t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" }), () =>
      void handleConfirmedCancel()
    );
  }
  if (coachCanCancelConfirmed) {
    addCancel("coachCancel", t("sessions.coachCancelCta", { defaultValue: "Cancel session" }), handleCoachCancel);
  }

  const ratingsPopup = (
    <RatingsModal
      visible={ratingsOpen}
      bookingId={sessionId}
      accountType={accountType}
      isFromCall={false}
      onSubmitted={() => {
        void markSessionRatingShown(sessionId);
        const patch = optimisticViewerRatingsPatch(viewSession ?? session, isTrainer);
        patchSessionInQueryCaches(queryClient, sessionId, patch);
        setLocalSession((prev: any) => ({ ...(prev ?? session), ...patch }));
        invalidateSessionsNow(queryClient);
      }}
      onClose={() => {
        setRatingsOpen(false);
        void fetchSessionDetail(sessionId).then((data) => {
          if (data?.session) {
            setLocalSession((prev: any) => ({
              ...(prev ?? session),
              ...data.session,
              _refund: data.refund,
            }));
          }
        });
      }}
    />
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => setModalShown(true)}
    >
      <View style={overlay.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={t("sessions.actionModal.closeA11y")}
        />
        <View style={[overlay.bottomSheet, styles.sheet]}>
          <View style={overlay.handle} />
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <AppText variant="titleMd" accessibilityRole="header">
                {pending && isTrainer
                  ? t("sessions.actionModal.newRequest")
                  : instant
                    ? t("sessions.actionModal.instantLesson")
                    : t("sessions.actionModal.sessionDetails")}
              </AppText>
              <Pill label={statusLabel} tone={statusTone} />
            </View>
            <CloseButton onPress={onClose} accessibilityLabel={t("sessions.actionModal.close")} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
            keyboardShouldPersistTaps="handled"
          >
            {outcomeLabel ? (
              <View style={styles.outcomeBanner}>
                <Icon name="alert-circle" size={18} color={c.dangerText} />
                <Text style={styles.outcomeBannerBody}>{outcomeLabel}</Text>
              </View>
            ) : null}

            <SessionHero
              name={otherName}
              role={isTrainer ? t("sessions.actionModal.trainee") : t("sessions.actionModal.coach")}
              photo={other?.profile_picture}
              date={dateLabel}
              time={[timeLabel, durationLabel].filter((v) => v && v !== "—").join(" · ")}
              timezoneLine={dualTz}
            />

            {viewSession?._cancellation ? (
              <SessionCancellationSummary cancellation={viewSession._cancellation} isTrainer={isTrainer} />
            ) : null}

            {pendingReschedule ? (
              <View style={styles.rescheduleCard}>
                <Text style={styles.rescheduleTitle}>
                  {isTrainer
                    ? t("sessions.reschedule.trainerAsked", { name: otherName })
                    : t("sessions.reschedule.waiting", { name: otherName })}
                </Text>
                <Text style={styles.rescheduleBody}>
                  {t("sessions.reschedule.proposed", {
                    when: pendingReschedule.start_time
                      ? DateTime.fromISO(pendingReschedule.start_time)
                          .setZone(viewerTz)
                          .toFormat("ccc, MMM d · h:mm a")
                      : "—",
                  })}
                </Text>
                {isTrainer ? (
                  <>
                    <Button
                      label={t("sessions.reschedule.acceptCta")}
                      leftIcon="checkmark-circle-outline"
                      onPress={() => handleRescheduleAction("accept")}
                      disabled={!!rescheduleBusy}
                      loading={rescheduleBusy === "accept"}
                    />
                    <Button
                      label={t("sessions.reschedule.declineCta")}
                      variant="secondary"
                      onPress={() => handleRescheduleAction("decline")}
                      disabled={!!rescheduleBusy}
                      loading={rescheduleBusy === "decline"}
                    />
                  </>
                ) : (
                  <Button
                    label={t("sessions.reschedule.withdrawCta")}
                    variant="secondary"
                    onPress={() => handleRescheduleAction("withdraw")}
                    disabled={!!rescheduleBusy}
                    loading={rescheduleBusy === "withdraw"}
                  />
                )}
              </View>
            ) : null}

            {lastRescheduleNote ? <Text style={styles.hint}>{lastRescheduleNote}</Text> : null}

            {pending && !isTrainer && !terminal ? (
              <View style={styles.waitingBox}>
                <ActivityIndicator color={c.brandAccent} />
                <Text style={styles.waitingText}>
                  {t("sessionPreview.waitingForCoach", {
                    defaultValue: "Waiting for your Expert to confirm this session…",
                  })}
                </Text>
              </View>
            ) : null}

            {pending && isTrainer && !terminal ? (
              <Text style={styles.hint}>
                {confirmPastStart
                  ? "Start time has passed, this request can no longer be confirmed."
                  : t("sessions.actionModal.trainerPendingHint")}
              </Text>
            ) : null}

            <DetailSection title={t("sessions.actionModal.booking")}>
              <DetailLine
                label={t("sessions.actionModal.type")}
                value={
                  instant
                    ? t("sessions.actionModal.instantLessonType")
                    : viewSession?.category || t("sessions.actionModal.scheduledSession")
                }
              />
              {viewSession?.instant_phase ? (
                <DetailLine
                  label={t("sessions.actionModal.phase")}
                  value={String(viewSession.instant_phase).replace(/_/g, " ")}
                />
              ) : null}
              {price ? <DetailLine label={t("sessions.actionModal.price")} value={price} /> : null}
              {escrowStatusLabel ? (
                <DetailLine label={t("sessions.actionModal.payment")} value={escrowStatusLabel} />
              ) : null}
              {requestedLabel ? (
                <DetailLine label={t("sessions.actionModal.requested")} value={requestedLabel} />
              ) : null}
              {ratingSummary && completed && !terminal ? (
                <DetailLine label={t("sessions.bookingDetails.yourRating")} value={ratingSummary} />
              ) : null}
              {Array.isArray(viewSession?._extension_breakdown) && viewSession._extension_breakdown.length > 0 ? (
                viewSession._extension_breakdown.map((row: any, idx: number) => (
                  <DetailLine
                    key={`ext-${row.extension_index ?? idx}`}
                    label={t("sessions.actionModal.extensionN", {
                      defaultValue: "Extension {{n}}",
                      n: (row.extension_index ?? idx) + 1,
                    })}
                    value={formatExtensionBreakdownLine(row, isTrainer)}
                  />
                ))
              ) : Array.isArray(viewSession?.extensions) && viewSession.extensions.length > 0 ? (
                <DetailLine
                  label={t("sessions.actionModal.extensions")}
                  value={t("sessions.actionModal.extensionsValue", {
                    count: viewSession.extensions.length,
                    minutes: viewSession.total_extended_minutes ?? 0,
                  })}
                />
              ) : null}
              {Array.isArray(viewSession?.early_end_reasons)
                ? viewSession.early_end_reasons.map((r: any, idx: number) => (
                    <DetailLine key={`early-end-${idx}`} {...describeEarlyEnd(r)} />
                  ))
                : null}
            </DetailSection>

            {hasRefund ? (
              <DetailSection title={t("sessions.actionModal.refund")}>
                {refundStatusLabel ? (
                  <DetailLine label={t("sessions.actionModal.refundStatus")} value={refundStatusLabel} />
                ) : null}
                {typeof refundAmount === "number" ? (
                  <DetailLine
                    label={t("sessions.actionModal.refundAmount", { defaultValue: "Refund amount" })}
                    value={`$${refundAmount.toFixed(2)}`}
                  />
                ) : null}
                {refundReasonLabel ? (
                  <DetailLine label={t("sessions.actionModal.refundReason")} value={refundReasonLabel} />
                ) : null}
                {extraTransferLabel ? (
                  <DetailLine label={t("sessions.bookingDetails.transfer")} value={extraTransferLabel} />
                ) : null}
                {refundExpectedBy ? (
                  <DetailLine
                    label={t("sessions.actionModal.refundExpected", { defaultValue: "Expected by" })}
                    value={new Date(String(refundExpectedBy)).toLocaleString()}
                  />
                ) : null}
                {refundFailure ? (
                  <DetailLine
                    label={t("sessions.actionModal.refundFailure", { defaultValue: "Refund issue" })}
                    value={String(refundFailure)}
                  />
                ) : null}
              </DetailSection>
            ) : null}

            <ActionList actions={actions} />

            {!instant && !terminal && !completed ? (
              <CancellationPolicyNote
                tiers={viewSession?._cancellation_policy?.tiers}
                grace={viewSession?._cancellation_policy?.grace}
                forCoach={isTrainer}
                style={styles.policy}
              />
            ) : null}
            {refundWindowLine ? <Text style={styles.hint}>{refundWindowLine}</Text> : null}
            {traineeCanCancelPending ? (
              <Text style={styles.hint}>
                {t("sessions.cancelBookingPolicy", {
                  defaultValue:
                    "You can cancel while your Expert has not confirmed. A full refund is issued automatically.",
                })}
              </Text>
            ) : null}
            <ActionList actions={cancelActions} />

            {showJoinHint && !showJoin ? <Text style={styles.hint}>{joinHint}</Text> : null}

            {sessionId ? (
              <Text style={styles.bookingRef}>
                {t("sessions.actionModal.bookingRef", { id: sessionId.slice(-8).toUpperCase() })}
              </Text>
            ) : null}
          </ScrollView>

          {hasFooter ? (
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
              {terminal ? (
                <Button
                  size="lg"
                  label={t("sessions.viewBookingDetails")}
                  leftIcon="document-text-outline"
                  onPress={() => setDetailsOpen(true)}
                />
              ) : null}

              {canConfirmRequest ? (
                <View style={styles.footerRow}>
                  <Button
                    size="lg"
                    style={{ flex: 1 }}
                    label={t("sessions.actionModal.decline")}
                    variant="ghost"
                    onPress={handleDecline}
                    disabled={!!busy}
                    loading={busy === "decline"}
                  />
                  <Button
                    size="lg"
                    style={{ flex: 2 }}
                    label={
                      busy === "confirm"
                        ? t("sessions.actionModal.confirming")
                        : t("sessions.actionModal.confirmSession")
                    }
                    onPress={handleConfirm}
                    disabled={!!busy || confirmPastStart}
                    loading={busy === "confirm"}
                  />
                </View>
              ) : null}

              {canAnswerInstant ? (
                <InstantLessonSessionActions
                  session={viewSession}
                  layout="column"
                  size="md"
                  onActionComplete={async () => {
                    await invalidateSessionsCache();
                    onClose();
                  }}
                />
              ) : null}

              {showJoin ? (
                <>
                  {showJoinHint ? <Text style={styles.footerHint}>{joinHint}</Text> : null}
                  <Button
                    size="lg"
                    label={
                      isRejoin
                        ? t("sessions.actionModal.rejoinSession")
                        : t("sessions.actionModal.joinSession")
                    }
                    leftIcon="videocam-outline"
                    onPress={handleJoin}
                    disabled={!joinEnabled}
                  />
                </>
              ) : null}

              {showEarlyEnd ? (
                <SessionEarlyEndActions
                  session={viewSession}
                  isTrainer={isTrainer}
                  layout="column"
                  onActionComplete={async () => {
                    await invalidateSessionsCache();
                    onSessionUpdated?.(viewSession);
                    onClose();
                  }}
                />
              ) : null}

              {showRate ? (
                <Button
                  size="lg"
                  label={t("sessions.actionModal.rateSession")}
                  leftIcon="star-outline"
                  onPress={() => setRatingsOpen(true)}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
      <BookingDetailsModal
        visible={detailsOpen}
        session={viewSession}
        isTrainer={isTrainer}
        accountType={accountType}
        viewerTimezone={viewerTz}
        onClose={() => setDetailsOpen(false)}
        onReportIssue={openReportIssue}
        onRateSession={() => setRatingsOpen(true)}
      >
        {detailsOpen ? ratingsPopup : null}
      </BookingDetailsModal>
      {detailsOpen ? null : ratingsPopup}
      {gamePlanEditOpen && planTrainerId && planTraineeId ? (
        <SessionGamePlanModal
          visible
          sessionId={sessionId}
          trainerId={planTrainerId}
          traineeId={planTraineeId}
          lockerEdit
          onClose={() => setGamePlanEditOpen(false)}
          onSaved={() => {
            setGamePlanEditOpen(false);
            void handoffQ.refetch();
          }}
        />
      ) : null}
      {rescheduleOpen ? (
        <RescheduleSessionSheet
          visible
          session={viewSession}
          otherName={otherName}
          currentWhen={dateTimeSummary}
          onClose={() => setRescheduleOpen(false)}
          onDone={() => {
            void invalidateSessionsCache();
            onClose();
          }}
        />
      ) : null}
      <LockerViewerModal
        visible={!!gamePlanViewer}
        onClose={() => setGamePlanViewer(null)}
        uri={gamePlanViewer?.uri ?? ""}
        title={gamePlanViewer?.title}
        mode={gamePlanViewer?.mode ?? "pdf"}
      />
    </Modal>
  );
}

const EARLY_END_LABELS: Record<string, string> = {
  session_completed_early: "Finished session early",
  technical_issue: "Technical issues",
  scheduling_conflict: "Scheduling conflict",
  enthusiasm_not_responsive: "Enthusiast not responsive",
  trainee_left_unexpectedly: "Enthusiast left unexpectedly",
  coach_not_responsive: "Expert not responsive",
  coach_left_unexpectedly: "Expert left unexpectedly",
  other: "Something else",
};

function describeEarlyEnd(r: any): { label: string; value: string } {
  const role = r?.by_role === "trainer" ? "Expert" : r?.by_role === "trainee" ? "Enthusiast" : "Participant";
  const code = String(r?.code ?? "");
  const text = String(r?.text ?? "").trim();
  const known = EARLY_END_LABELS[code] ?? code;
  const value = code === "other" || !code ? text || "Something else" : text ? `${known}: ${text}` : known;

  return { label: `Early end · ${role}`, value };
}
