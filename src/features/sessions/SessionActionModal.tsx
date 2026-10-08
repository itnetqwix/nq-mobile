import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Button, ImageWithSkeleton, Pill } from "../../components/ui";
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
import { getS3ImageUrl } from "../../lib/imageUtils";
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
} from "../../lib/sessions/sessionUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getRefundReasonI18nKey } from "../../lib/sessions/refundReasonLabels";
import { navigationRef } from "../../navigation/navigationRef";
import { addSessionToCalendar } from "../../lib/calendar/addToCalendar";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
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
import { Icon, type IconName } from "@/components/ui";
import {
  resolveSessionGamePlanViewer,
  sessionPartyIds,
  type GamePlanViewerPayload,
} from "./lib/sessionGamePlanAccess";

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
        ? !canJoinSession(viewSession)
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
      notify.success(t("sessions.actionModal.sessionConfirmedBody"));
      onClose();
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
              }
              onClose();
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
                    defaultValue: "You're offline — we'll cancel this booking when you're back online.",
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
        Alert.alert(
          t("sessions.reschedule.doneTitle"),
          t(`sessions.reschedule.${action}Done`),
          [{ text: t("common.ok"), onPress: onClose }]
        );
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
          navigationRef.navigate("Meeting", {
            lessonId: sessionId,
            refreshIce: true,
          } as never);
        }
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : t("sessions.actionModal.joinReadinessFailed");
        Alert.alert(t("sessions.actionModal.cannotJoinTitle"), msg);
      }
    })();
  }, [sessionId, joinEnabled, onClose]);

  if (!viewSession) return null;

  const avatarUrl = getS3ImageUrl(other?.profile_picture);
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
          style={StyleSheet.absoluteFillObject}
          onPress={onClose}
          accessibilityLabel={t("sessions.actionModal.closeA11y")}
        />
        <View style={[overlay.bottomSheet, styles.sheet]}>
          <View style={overlay.handle} />
          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Status / payment banner */}
            {outcomeLabel ? (
              <View style={styles.outcomeBanner}>
                <Icon name="alert-circle" size={18} color={c.dangerText} />
                <Text style={styles.outcomeBannerBody} numberOfLines={2}>
                  {outcomeLabel}
                </Text>
              </View>
            ) : escrowStatusLabel ? (
              <View style={styles.paymentBanner}>
                <Icon name="checkmark-circle" size={18} color={c.brandTextOn} />
                <Text style={styles.paymentBannerText} numberOfLines={1}>
                  {escrowStatusLabel}
                </Text>
                <Pressable onPress={onClose} hitSlop={8} style={styles.bannerClose}>
                  <Icon name="close" size={18} color={c.brandTextOn} />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.headerRow}>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>
                  {pending && isTrainer
                    ? t("sessions.actionModal.newRequest")
                    : instant
                      ? t("sessions.actionModal.instantLesson")
                      : t("sessions.actionModal.sessionDetails")}
                </Text>
                <Text style={styles.subtitle}>
                  {pending
                    ? t("sessions.actionModal.reviewRequestSubtitle", {
                        defaultValue: "Review this booking request",
                      })
                    : t("sessions.actionModal.reviewSubtitle", {
                        defaultValue: "Review your upcoming session",
                      })}
                </Text>
                <View style={{ marginTop: space.sm, alignSelf: "flex-start" }}>
                  <Pill
                    label={statusLabel}
                    tone={pending ? "warning" : status === "confirmed" ? "success" : "info"}
                  />
                </View>
              </View>
              <Pressable
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={12}
                accessibilityLabel={t("sessions.actionModal.close")}
              >
                <Icon name="close" size={22} color={c.textMuted} />
              </Pressable>
            </View>

            {/* Bento: Date & Time + Duration */}
            <View style={styles.bentoRow}>
              <View style={styles.bentoTile}>
                <View style={styles.bentoIcon}>
                  <Icon name="calendar-outline" size={22} color={c.brandNavy} />
                </View>
                <View style={styles.bentoCopy}>
                  <Text style={styles.bentoLabel}>{t("sessions.actionModal.dateTime", { defaultValue: "Date & Time" })}</Text>
                  <Text style={styles.bentoValue} numberOfLines={2}>
                    {dateTimeSummary}
                  </Text>
                </View>
              </View>
              <View style={styles.bentoTile}>
                <View style={styles.bentoIcon}>
                  <Icon name="time-outline" size={22} color={c.brandNavy} />
                </View>
                <View style={styles.bentoCopy}>
                  <Text style={styles.bentoLabel}>{t("sessions.actionModal.duration", { defaultValue: "Duration" })}</Text>
                  <Text style={styles.bentoValue} numberOfLines={1}>
                    {durationLabel}
                  </Text>
                </View>
              </View>
            </View>

            {dualTz ? <Text style={styles.dualTz}>{dualTz}</Text> : null}

            {/* Participants */}
            <Text style={styles.sectionLabel}>
              {t("sessions.actionModal.participants", { defaultValue: "Participants" })}
            </Text>
            <View style={styles.participantCard}>
              {avatarUrl ? (
                <ImageWithSkeleton
                  uri={avatarUrl}
                  width={48}
                  height={48}
                  borderRadius={24}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatarFallbackSm}>
                  <Text style={styles.avatarInitialSm}>{otherName[0]?.toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.profileMeta}>
                <Text style={styles.name} numberOfLines={1}>
                  {otherName}
                </Text>
                <Text style={styles.role}>
                  {isTrainer ? t("sessions.actionModal.trainee") : t("sessions.actionModal.coach")}
                </Text>
              </View>
              <View style={styles.roleChip}>
                <Text style={styles.roleChipText}>
                  {isTrainer ? "ENTHUSIAST" : "COACH"}
                </Text>
              </View>
            </View>

            {/* Context card */}
            <View style={styles.contextCard}>
              <Icon
                name={instant ? "flash" : "information-circle-outline"}
                size={20}
                color={c.brandNavy}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.contextTitle}>
                  {instant
                    ? t("sessions.actionModal.instantLessonType")
                    : viewSession?.category || t("sessions.actionModal.scheduledSession")}
                </Text>
                <Text style={styles.contextBody}>
                  {[
                    requestedLabel
                      ? t("sessions.actionModal.requestedAt", {
                          value: requestedLabel,
                          defaultValue: "Requested {{value}}",
                        })
                      : null,
                    price
                      ? t("sessions.actionModal.priceValue", {
                          value: price,
                          defaultValue: "Price {{value}}",
                        })
                      : null,
                    viewSession?.instant_phase
                      ? String(viewSession.instant_phase).replace(/_/g, " ")
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") ||
                    t("sessions.actionModal.contextFallback", {
                      defaultValue: "Secure NetQwix lesson booking",
                    })}
                </Text>
              </View>
            </View>

            {/* Extra payment / refund / early-end detail rows when present */}
            {(refundStatusLabel ||
              refundReasonLabel ||
              (escrowStatusLabel && outcomeLabel) ||
              (Array.isArray(viewSession?.early_end_reasons) &&
                viewSession.early_end_reasons.length > 0) ||
              (Array.isArray(viewSession?.extensions) && viewSession.extensions.length > 0) ||
              refundTransferLabel ||
              typeof viewSession?._refund?.amount === "number" ||
              viewSession?._refund?.expected_by ||
              viewSession?._refund?.failure_reason ||
              viewSession?._refund?.transfer?.failure_reason) ? (
              <View style={styles.detailCard}>
                {refundStatusLabel ? (
                  <DetailRow
                    icon="return-down-back-outline"
                    label={t("sessions.actionModal.refundStatus")}
                    value={refundStatusLabel}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {refundReasonLabel ? (
                  <DetailRow
                    icon="information-circle-outline"
                    label={t("sessions.actionModal.refundReason")}
                    value={refundReasonLabel}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {escrowStatusLabel && outcomeLabel ? (
                  <DetailRow
                    icon="shield-outline"
                    label={t("sessions.actionModal.payment")}
                    value={escrowStatusLabel}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {typeof viewSession?._refund?.amount === "number" ? (
                  <DetailRow
                    icon="cash-outline"
                    label={t("sessions.actionModal.refundAmount", {
                      defaultValue: "Refund amount",
                    })}
                    value={`$${Number(viewSession._refund.amount).toFixed(2)}`}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {refundTransferLabel && !refundStatusLabel?.includes(refundTransferLabel) ? (
                  <DetailRow
                    icon="cash-outline"
                    label={t("sessions.actionModal.refund")}
                    value={refundTransferLabel}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {viewSession?._refund?.expected_by ? (
                  <DetailRow
                    icon="time-outline"
                    label={t("sessions.actionModal.refundExpected", {
                      defaultValue: "Expected by",
                    })}
                    value={new Date(
                      String(viewSession._refund.expected_by)
                    ).toLocaleString()}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {viewSession?._refund?.failure_reason ||
                viewSession?._refund?.transfer?.failure_reason ? (
                  <DetailRow
                    icon="alert-circle-outline"
                    label={t("sessions.actionModal.refundFailure", {
                      defaultValue: "Refund issue",
                    })}
                    value={String(
                      viewSession._refund?.failure_reason ||
                        viewSession._refund?.transfer?.failure_reason
                    )}
                    styles={styles}
                    c={c}
                  />
                ) : null}
                {Array.isArray(viewSession?.early_end_reasons) &&
                viewSession.early_end_reasons.length > 0
                  ? viewSession.early_end_reasons.map((r: any, idx: number) => {
                      const role =
                        r?.by_role === "trainer"
                          ? "Expert"
                          : r?.by_role === "trainee"
                            ? "Enthusiast"
                            : "Participant";
                      const code = String(r?.code ?? "");
                      const text = String(r?.text ?? "").trim();
                      const labelMap: Record<string, string> = {
                        session_completed_early: "Finished session early",
                        technical_issue: "Technical issues",
                        scheduling_conflict: "Scheduling conflict",
                        enthusiasm_not_responsive: "Enthusiast not responsive",
                        trainee_left_unexpectedly: "Enthusiast left unexpectedly",
                        coach_not_responsive: "Expert not responsive",
                        coach_left_unexpectedly: "Expert left unexpectedly",
                        other: "Something else",
                      };
                      const value =
                        code === "other" || !code
                          ? text || "Something else"
                          : text
                            ? `${labelMap[code] ?? code}: ${text}`
                            : labelMap[code] ?? code;
                      return (
                        <DetailRow
                          key={`early-end-${idx}`}
                          icon="flag-outline"
                          label={`Early end · ${role}`}
                          value={value}
                          styles={styles}
                          c={c}
                        />
                      );
                    })
                  : null}
                {Array.isArray(viewSession?._extension_breakdown) &&
                viewSession._extension_breakdown.length > 0
                  ? viewSession._extension_breakdown.map((row: any, idx: number) => (
                      <DetailRow
                        key={`ext-${row.extension_index ?? idx}`}
                        icon="add-circle-outline"
                        label={t("sessions.actionModal.extensionN", {
                          defaultValue: "Extension {{n}}",
                          n: (row.extension_index ?? idx) + 1,
                        })}
                        value={formatExtensionBreakdownLine(row, isTrainer)}
                        styles={styles}
                        c={c}
                      />
                    ))
                  : Array.isArray(viewSession?.extensions) && viewSession.extensions.length > 0 ? (
                  <DetailRow
                    icon="add-circle-outline"
                    label={t("sessions.actionModal.extensions")}
                    value={t("sessions.actionModal.extensionsValue", {
                      count: viewSession.extensions.length,
                      minutes: viewSession.total_extended_minutes ?? 0,
                    })}
                    styles={styles}
                    c={c}
                  />
                ) : null}
              </View>
            ) : null}

            {pending && isTrainer && !terminal ? (
              <Text style={styles.hint}>
                {confirmPastStart
                  ? "Start time has passed — this request can no longer be confirmed."
                  : t("sessions.actionModal.trainerPendingHint")}
              </Text>
            ) : null}

            {!terminal && !joinEnabled && !!joinHint ? (
              <Text style={styles.hint}>{joinHint}</Text>
            ) : null}

            <View style={styles.actions}>
              {terminal ? (
                <Button
                  label={t("sessions.viewBookingDetails")}
                  leftIcon="document-text-outline"
                  onPress={() => setDetailsOpen(true)}
                />
              ) : null}

              {isTrainer && pending && !instant && !terminal ? (
                <>
                  <Button
                    label={
                      busy === "confirm"
                        ? t("sessions.actionModal.confirming")
                        : t("sessions.actionModal.confirmSession")
                    }
                    leftIcon="checkmark-circle-outline"
                    onPress={handleConfirm}
                    disabled={!!busy || confirmPastStart}
                    loading={busy === "confirm"}
                  />
                  <Button
                    label={t("sessions.actionModal.decline")}
                    variant="danger"
                    leftIcon="close-circle-outline"
                    onPress={handleDecline}
                    disabled={!!busy}
                    loading={busy === "decline"}
                  />
                </>
              ) : null}

              {isTrainer && pending && instant && !terminal ? (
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

              {!terminal && !pending && !completed && (
                <Button
                  label={
                    isRejoin
                      ? t("sessions.actionModal.rejoinSession")
                      : t("sessions.actionModal.joinSession")
                  }
                  leftIcon="videocam-outline"
                  onPress={handleJoin}
                  disabled={!joinEnabled}
                />
              )}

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

              {completed && !terminal ? (
                <>
                  {showGamePlanActions ? (
                    <>
                      <Button
                        label={
                          gamePlanBusy
                            ? t("sessions.actionModal.openingGamePlan")
                            : gamePlanTitle
                              ? t("sessions.actionModal.viewGamePlanNamed", { title: gamePlanTitle })
                              : t("sessions.actionModal.viewGamePlan")
                        }
                        leftIcon="document-text-outline"
                        onPress={() => void openGamePlanViewer()}
                        disabled={gamePlanBusy}
                        loading={gamePlanBusy}
                      />
                      {isTrainer && planTrainerId && planTraineeId ? (
                        <Button
                          label={t("sessions.actionModal.editGamePlan")}
                          variant="secondary"
                          leftIcon="create-outline"
                          onPress={() => setGamePlanEditOpen(true)}
                        />
                      ) : null}
                    </>
                  ) : null}
                  {ratingSummary ? (
                    <Text style={styles.hint}>
                      {t("sessions.actionModal.yourRating", { rating: ratingSummary })}
                    </Text>
                  ) : null}
                  {!viewerRated ? (
                    <Button
                      label={t("sessions.actionModal.rateSession")}
                      leftIcon="star-outline"
                      onPress={() => setRatingsOpen(true)}
                    />
                  ) : null}
                  <Button
                    label={t("sessions.actionModal.reportIssue")}
                    variant="secondary"
                    leftIcon="flag-outline"
                    onPress={openReportIssue}
                  />
                </>
              ) : null}

              {viewSession?._cancellation ? (
                <SessionCancellationSummary
                  cancellation={viewSession._cancellation}
                  isTrainer={isTrainer}
                />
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

              {!isTrainer && rescheduleOn && rescheduleInfo?.allowed ? (
                <Button
                  label={
                    rescheduleInfo.mode === "request"
                      ? t("sessions.reschedule.ctaWithCount", {
                          count: rescheduleInfo.count,
                          max: rescheduleInfo.max,
                        })
                      : t("sessions.reschedule.cta")
                  }
                  variant="secondary"
                  leftIcon="calendar-outline"
                  onPress={() => setRescheduleOpen(true)}
                  disabled={!!busy}
                />
              ) : null}

              {!instant && !terminal && (pending || confirmedUpcoming) && viewSession?.start_time ? (
                <Button
                  label={t("sessions.addToCalendar", { defaultValue: "Add to calendar" })}
                  variant="secondary"
                  leftIcon="calendar-outline"
                  onPress={() =>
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
                    })
                  }
                />
              ) : null}

              {!instant && !terminal && !completed ? (
                <CancellationPolicyNote
                  tiers={viewSession?._cancellation_policy?.tiers}
                  grace={viewSession?._cancellation_policy?.grace}
                  forCoach={isTrainer}
                />
              ) : null}

              {pending && !isTrainer && !instant && !terminal ? (
                <>
                  <View style={styles.waitingBox}>
                    <ActivityIndicator color={c.brandNavy} />
                    <Text style={styles.waitingText}>
                      {t("sessionPreview.waitingForCoach", {
                        defaultValue: "Waiting for your Expert to confirm this session…",
                      })}
                    </Text>
                  </View>
                  <Text style={styles.hint}>
                    {t("sessions.cancelBookingPolicy", {
                      defaultValue:
                        "You can cancel while your Expert has not confirmed. A full refund is issued automatically.",
                    })}
                  </Text>
                  <Button
                    label={
                      busy === "cancel"
                        ? t("sessions.cancelling", { defaultValue: "Cancelling…" })
                        : t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" })
                    }
                    variant="danger"
                    leftIcon="close-circle-outline"
                    onPress={handleTraineeCancel}
                    disabled={!!busy}
                    loading={busy === "cancel"}
                  />
                </>
              ) : null}

              {traineeCanCancelConfirmed ? (
                <Button
                  label={
                    busy === "cancel"
                      ? t("sessions.cancelling", { defaultValue: "Cancelling…" })
                      : t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" })
                  }
                  variant="danger"
                  leftIcon="close-circle-outline"
                  onPress={() => void handleConfirmedCancel()}
                  disabled={!!busy}
                  loading={busy === "cancel"}
                />
              ) : null}

              {coachCanCancelConfirmed ? (
                <Button
                  label={
                    busy === "cancel"
                      ? t("sessions.cancelling", { defaultValue: "Cancelling…" })
                      : t("sessions.coachCancelCta", { defaultValue: "Cancel session" })
                  }
                  variant="danger"
                  leftIcon="close-circle-outline"
                  onPress={handleCoachCancel}
                  disabled={!!busy}
                  loading={busy === "cancel"}
                />
              ) : null}

              {refundWindowLine ? <Text style={styles.hint}>{refundWindowLine}</Text> : null}

              {pending && !isTrainer && instant && !terminal ? (
                <View style={styles.waitingBox}>
                  <ActivityIndicator color={c.brandNavy} />
                  <Text style={styles.waitingText}>
                    {t("sessionPreview.waitingForCoach", {
                      defaultValue: "Waiting for your Expert to confirm this session…",
                    })}
                  </Text>
                </View>
              ) : null}

              {!terminal ? (
                <Pressable style={styles.detailsLink} onPress={() => setDetailsOpen(true)}>
                  <Text style={styles.detailsLinkText}>
                    {t("sessions.actionModal.viewFullDetails")}
                  </Text>
                  <Icon name="chevron-forward" size={16} color={c.brandNavy} />
                </Pressable>
              ) : null}
            </View>

            {sessionId ? (
              <Text style={styles.secureFooter}>
                {t("sessions.actionModal.secureFooter", {
                  id: sessionId.slice(-8).toUpperCase(),
                  defaultValue: "ID: {{id}} · Secure connection enabled",
                })}
              </Text>
            ) : null}
          </ScrollView>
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
      />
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

function DetailRow({
  icon,
  label,
  value,
  styles,
  c,
}: {
  icon: IconName;
  label: string;
  value: string;
  styles: ReturnType<typeof useStyles>;
  c: ReturnType<typeof useThemeColors>;
}) {
  return (
    <View style={styles.detailRow}>
      <Icon name={icon} size={18} color={c.brandNavy} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      sheet: {
        maxHeight: "92%",
        paddingBottom: space.xl,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        overflow: "hidden",
      },
      paymentBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: 12,
        backgroundColor: palette.brandNavy,
      },
      paymentBannerText: {
        ...typography.label,
        color: palette.brandTextOn,
        fontWeight: "700",
        flex: 1,
      },
      bannerClose: { padding: 2 },
      headerRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
        marginBottom: space.md,
      },
      headerCopy: { flex: 1, gap: 4 },
      closeBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceMuted ?? palette.surface,
      },
      outcomeBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: 12,
        backgroundColor: palette.dangerSubtle,
      },
      outcomeBannerBody: { ...typography.bodyMd, color: palette.dangerText, flex: 1, fontWeight: "600" },
      title: {
        fontSize: 24,
        lineHeight: 32,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
      },
      subtitle: {
        ...typography.bodyMd,
        color: palette.textMuted,
      },
      bentoRow: {
        flexDirection: "row",
        gap: space.sm,
        paddingHorizontal: space.lg,
        marginBottom: space.md,
      },
      bentoTile: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
        borderWidth: 1,
        borderColor: palette.border,
      },
      bentoIcon: {
        width: 44,
        height: 44,
        borderRadius: radii.md,
        backgroundColor: (palette.brandNavy ?? "#00003c") + "0D",
        alignItems: "center",
        justifyContent: "center",
      },
      bentoCopy: { flex: 1, minWidth: 0 },
      bentoLabel: {
        ...typography.caption,
        fontSize: 11,
        fontWeight: "600",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.3,
      },
      bentoValue: {
        ...typography.label,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
        marginTop: 2,
      },
      sectionLabel: {
        ...typography.label,
        fontWeight: "700",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.8,
        fontSize: 12,
        paddingHorizontal: space.lg,
        marginBottom: space.sm,
      },
      participantCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        marginHorizontal: space.lg,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.xl ?? 16,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      avatarFallbackSm: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitialSm: { color: palette.brandTextOn, fontSize: 18, fontWeight: "700" },
      profileMeta: { flex: 1, minWidth: 0 },
      name: { ...typography.subtitle, color: palette.text, fontWeight: "700" },
      role: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      roleChip: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radii.pill,
        backgroundColor: palette.brandSubtle ?? palette.surfaceMuted,
      },
      roleChipText: {
        fontSize: 10,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
        letterSpacing: 0.4,
      },
      contextCard: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginHorizontal: space.lg,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.xl ?? 16,
        borderWidth: 2,
        borderStyle: "dashed",
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      contextTitle: {
        ...typography.label,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
      },
      contextBody: {
        ...typography.bodySm,
        color: palette.textMuted,
        marginTop: 4,
        lineHeight: 20,
      },
      detailCard: {
        marginHorizontal: space.lg,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surface,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      detailRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      detailLabel: { ...typography.caption, color: palette.textMuted, width: 72 },
      detailValue: { ...typography.bodySm, color: palette.text, flex: 1, fontWeight: "600" },
      hint: {
        ...typography.caption,
        color: palette.textMuted,
        marginHorizontal: space.lg,
        marginTop: space.sm,
        lineHeight: 18,
      },
      actions: {
        paddingHorizontal: space.lg,
        paddingTop: space.md,
        gap: space.sm,
      },
      waitingBox: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surface,
      },
      waitingText: { ...typography.bodySm, color: palette.textMuted, flex: 1 },
      rescheduleCard: {
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.warningSubtle ?? palette.surface,
        borderWidth: 1,
        borderColor: (palette.warning ?? palette.border) + "55",
        gap: space.sm,
      },
      rescheduleTitle: { ...typography.label, fontWeight: "700", color: palette.text },
      rescheduleBody: { ...typography.bodySm, color: palette.text },
      dualTz: {
        ...typography.caption,
        color: palette.textMuted,
        marginTop: -space.sm,
        marginBottom: space.md,
        paddingHorizontal: space.lg,
      },
      detailsLink: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        marginTop: space.sm,
        paddingVertical: space.sm,
      },
      detailsLinkText: { ...typography.bodySm, fontWeight: "600", color: palette.brandNavy },
      secureFooter: {
        textAlign: "center",
        ...typography.caption,
        fontSize: 11,
        color: palette.textMuted,
        opacity: 0.65,
        textTransform: "uppercase",
        letterSpacing: 1,
        marginTop: space.md,
        marginBottom: space.sm,
        paddingHorizontal: space.lg,
      },
    })
  );
}
