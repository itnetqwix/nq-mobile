import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { fetchSessionDetail, updateBookedSessionStatus } from "../home/api/homeApi";
import { invalidateSessions, patchSessionInQueryCaches } from "../../lib/queryInvalidation";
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
  formatSessionWhen,
  getJoinDisabledReason,
  getOtherParty,
  getSessionOutcomeI18nKey,
  isInstantLesson,
  isPendingBooking,
  isSessionTerminalForUI,
  normalizeSessionStatus,
} from "../../lib/sessions/sessionUtils";
import { useAppTranslation } from "../../i18n/useAppTranslation";
import { getRefundReasonI18nKey } from "../../lib/sessions/refundReasonLabels";
import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
  useNotifications,
} from "../notifications/NotificationContext";
import { navigationRef } from "../../navigation/navigationRef";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { BookingDetailsModal } from "./components/BookingDetailsModal";
import { RatingsModal } from "../calling/components/RatingsModal";
import { formatDualTimezoneLine } from "../../lib/sessions/formatDualTimezone";
import {
  getViewerRatingSummary,
  hasViewerRated,
} from "../../lib/sessions/sessionRatingUtils";
import { formatEscrowStatusLabel, formatRefundStatusLabel } from "../../lib/payments/paymentStatusLabels";
import { formatRefundTransferLabel } from "../../lib/sessions/refundTransferLabel";
import { InstantLessonSessionActions } from "../instant-lesson/components/InstantLessonSessionActions";
import { SessionEarlyEndActions } from "./components/SessionEarlyEndActions";
import { fetchSessionJoinReadiness } from "../calling/sessionLiveApi";
import { fetchSessionHandoffSummary } from "../calling/sessionLiveApi";
import { SessionGamePlanModal } from "../calling/components/SessionGamePlanModal";
import { LockerViewerModal } from "../dashboard/components/locker/LockerViewerModal";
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
};

export function SessionActionModal({ visible, session, onClose, onSessionUpdated }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const { user, accountType } = useAuth();
  const { emitNotification } = useNotifications();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"confirm" | "decline" | "cancel" | null>(null);
  const [localSession, setLocalSession] = useState<any | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const [gamePlanViewer, setGamePlanViewer] = useState<GamePlanViewerPayload | null>(null);
  const [gamePlanEditOpen, setGamePlanEditOpen] = useState(false);
  const [gamePlanBusy, setGamePlanBusy] = useState(false);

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
        setLocalSession((prev: any) => ({
          ...(prev ?? session),
          ...data.session,
          trainer_info: data.trainer
            ? { ...(prev ?? session)?.trainer_info, ...data.trainer }
            : (prev ?? session)?.trainer_info,
          trainee_info: data.trainee
            ? { ...(prev ?? session)?.trainee_info, ...data.trainee }
            : (prev ?? session)?.trainee_info,
          _escrow: data.escrow,
          _refund: data.refund,
        }));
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
    ? new Date(viewSession.requested_at || viewSession.createdAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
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
    invalidateSessions(queryClient);
    await queryClient.invalidateQueries({ queryKey: queryKeys.presence.onlineUsers });
  }, [queryClient]);

  const handleConfirm = useCallback(async () => {
    if (!sessionId) return;
    setBusy("confirm");
    const priorStatus = viewSession?.status;
    const optimistic = { ...viewSession, status: "confirmed" };
    setLocalSession(optimistic);
    patchSessionInQueryCaches(queryClient, sessionId, { status: "confirmed" });
    try {
      await updateBookedSessionStatus(sessionId, "confirmed");
      onSessionUpdated?.(optimistic);
      const traineeId = String(viewSession?.trainee_info?._id ?? "");
      if (traineeId) {
        emitNotification({
          title: NOTIFICATION_TITLES.sessionConfirmation,
          description: "Your upcoming training session has been confirmed.",
          senderId: String(user?._id ?? ""),
          receiverId: traineeId,
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
          bookingInfo: viewSession,
        });
      }
      await invalidateSessionsCache();
      Alert.alert(
        t("sessions.actionModal.sessionConfirmedTitle"),
        t("sessions.actionModal.sessionConfirmedBody"),
        [{ text: t("common.ok") }]
      );
    } catch (e: unknown) {
      if (priorStatus) {
        setLocalSession(viewSession);
        patchSessionInQueryCaches(queryClient, sessionId, { status: priorStatus });
      }
      if (isNetworkRequestError(e)) {
        await enqueueOfflineSessionStatusUpdate(sessionId, "confirmed");
        Alert.alert(
          t("sessions.offlineTitle"),
          t("sessions.actionModal.offlineConfirmBody")
        );
      } else {
        const msg = e instanceof Error ? e.message : t("sessions.actionModal.confirmFailed");
        Alert.alert(t("sessions.actionModal.confirmFailedTitle"), msg);
      }
    } finally {
      setBusy(null);
    }
  }, [sessionId, viewSession, user, emitNotification, invalidateSessionsCache, onSessionUpdated, queryClient]);

  const handleDecline = useCallback(() => {
    if (!sessionId) return;
    Alert.alert(
      t("sessions.actionModal.declineTitle"),
      t("sessions.actionModal.declineBody"),
      [
        { text: t("sessions.actionModal.keep"), style: "cancel" },
        {
          text: t("sessions.actionModal.decline"),
          style: "destructive",
          onPress: async () => {
            setBusy("decline");
            const priorStatus = viewSession?.status;
            patchSessionInQueryCaches(queryClient, sessionId, { status: "canceled" });
            try {
              await updateBookedSessionStatus(sessionId, "canceled");
              const traineeId = String(viewSession?.trainee_info?._id ?? "");
              if (traineeId) {
                emitNotification({
                  title: NOTIFICATION_TITLES.sessionCancellation,
                  description: "Your session request was declined by the coach.",
                  senderId: String(user?._id ?? ""),
                  receiverId: traineeId,
                  type: NOTIFICATION_TYPES.TRANSCATIONAL,
                  bookingInfo: viewSession,
                });
              }
              await invalidateSessionsCache();
              onClose();
            } catch (e: unknown) {
              if (priorStatus) {
                patchSessionInQueryCaches(queryClient, sessionId, { status: priorStatus });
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
  }, [sessionId, viewSession, user, emitNotification, invalidateSessionsCache, onClose]);

  const handleTraineeCancel = useCallback(() => {
    if (!sessionId) return;
    Alert.alert(
      t("sessions.cancelBookingTitle", { defaultValue: "Cancel this booking?" }),
      t("sessions.cancelBookingBody", {
        defaultValue:
          "Your coach has not confirmed yet. Cancelling now releases the escrow hold and starts a full refund to your original payment method. Refunds usually appear within 5–10 business days.",
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" }),
          style: "destructive",
          onPress: async () => {
            setBusy("cancel");
            const priorStatus = viewSession?.status;
            patchSessionInQueryCaches(queryClient, sessionId, { status: "canceled" });
            try {
              await updateBookedSessionStatus(sessionId, "canceled");
              const trainerId = String(viewSession?.trainer_info?._id ?? viewSession?.trainer_id ?? "");
              if (trainerId) {
                emitNotification({
                  title: NOTIFICATION_TITLES.sessionCancellation,
                  description: "A trainee cancelled their pending session request.",
                  senderId: String(user?._id ?? ""),
                  receiverId: trainerId,
                  type: NOTIFICATION_TYPES.TRANSCATIONAL,
                  bookingInfo: viewSession,
                });
              }
              await invalidateSessionsCache();
              Alert.alert(
                t("sessions.cancelBookingSuccessTitle", { defaultValue: "Booking cancelled" }),
                t("sessions.cancelBookingSuccessBody", {
                  defaultValue: "Your refund has been initiated. You can track it in Wallet → Activity.",
                }),
                [{ text: t("common.ok", { defaultValue: "OK" }), onPress: onClose }]
              );
            } catch (e: unknown) {
              if (priorStatus) {
                patchSessionInQueryCaches(queryClient, sessionId, { status: priorStatus });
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
    user,
    emitNotification,
    invalidateSessionsCache,
    onClose,
    queryClient,
    t,
  ]);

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
  const statusLabel = pending
    ? t("sessions.actionModal.awaitingConfirmation")
    : status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
            <View style={styles.headerRow}>
              <View style={styles.headerIcon}>
                <Ionicons
                  name={instant ? "flash" : "calendar"}
                  size={22}
                  color={c.brandNavy}
                />
              </View>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>
                  {pending && isTrainer
                    ? t("sessions.actionModal.newRequest")
                    : instant
                      ? t("sessions.actionModal.instantLesson")
                      : t("sessions.actionModal.sessionDetails")}
                </Text>
                <Pill
                  label={statusLabel}
                  tone={pending ? "warning" : status === "confirmed" ? "success" : "info"}
                />
              </View>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t("sessions.actionModal.close")}>
                <Ionicons name="close" size={24} color={c.textMuted} />
              </Pressable>
            </View>

            {outcomeLabel ? (
              <View style={styles.outcomeBanner}>
                <Ionicons name="alert-circle-outline" size={20} color={c.dangerText} />
                <View style={styles.outcomeBannerText}>
                  <Text style={styles.outcomeBannerTitle}>{t("sessions.outcomeLabel")}</Text>
                  <Text style={styles.outcomeBannerBody}>{outcomeLabel}</Text>
                </View>
              </View>
            ) : null}

            <View style={styles.profileRow}>
              {avatarUrl ? (
                <ImageWithSkeleton
                  uri={avatarUrl}
                  width={72}
                  height={72}
                  borderRadius={36}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarInitial}>{otherName[0]?.toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.profileMeta}>
                <Text style={styles.name}>{otherName}</Text>
                <Text style={styles.role}>
                  {isTrainer ? t("sessions.actionModal.trainee") : t("sessions.actionModal.coach")}
                </Text>
              </View>
            </View>

            <View style={styles.detailCard}>
              <DetailRow icon="calendar-outline" label={t("sessions.actionModal.date")} value={dateLabel} styles={styles} c={c} />
              {!!timeLabel && (
                <DetailRow icon="time-outline" label={t("sessions.actionModal.time")} value={timeLabel} styles={styles} c={c} />
              )}
              {requestedLabel ? (
                <DetailRow icon="time-outline" label={t("sessions.actionModal.requested")} value={requestedLabel} styles={styles} c={c} />
              ) : null}
              {dualTz ? (
                <Text style={styles.dualTz}>{dualTz}</Text>
              ) : null}
              {!!price && (
                <DetailRow icon="card-outline" label={t("sessions.actionModal.price")} value={price} styles={styles} c={c} />
              )}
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
              {Array.isArray(viewSession?.early_end_reasons) &&
              viewSession.early_end_reasons.length > 0
                ? viewSession.early_end_reasons.map((r: any, idx: number) => {
                    const role =
                      r?.by_role === "trainer"
                        ? "Coach"
                        : r?.by_role === "trainee"
                          ? "Trainee"
                          : "Participant";
                    const code = String(r?.code ?? "");
                    const text = String(r?.text ?? "").trim();
                    const labelMap: Record<string, string> = {
                      session_completed_early: "Session completed early",
                      technical_issue: "Technical / connection issue",
                      scheduling_conflict: "Scheduling conflict",
                      enthusiasm_not_responsive: "Enthu. is not responsive",
                      trainee_left_unexpectedly: "Trainee left unexpectedly",
                      coach_not_responsive: "Coach is not responsive",
                      coach_left_unexpectedly: "Coach left unexpectedly",
                      other: "Other",
                    };
                    const value =
                      code === "other" || !code
                        ? text || "Other"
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
              {viewSession?.instant_phase ? (
                <DetailRow
                  icon="pulse-outline"
                  label={t("sessions.actionModal.phase")}
                  value={String(viewSession.instant_phase).replace(/_/g, " ")}
                  styles={styles}
                  c={c}
                />
              ) : null}
              {escrowStatusLabel ? (
                <DetailRow
                  icon="shield-outline"
                  label={t("sessions.actionModal.payment")}
                  value={escrowStatusLabel}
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
              {Array.isArray(viewSession?.extensions) && viewSession.extensions.length > 0 ? (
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
              <DetailRow
                icon={instant ? "flash-outline" : "bookmark-outline"}
                label={t("sessions.actionModal.type")}
                value={
                  instant
                    ? t("sessions.actionModal.instantLessonType")
                    : t("sessions.actionModal.scheduledSession")
                }
                styles={styles}
                c={c}
              />
            </View>

            {pending && isTrainer && !terminal ? (
              <Text style={styles.hint}>{t("sessions.actionModal.trainerPendingHint")}</Text>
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
                    disabled={!!busy}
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

              {pending && !isTrainer && !instant && !terminal ? (
                <>
                  <View style={styles.waitingBox}>
                    <ActivityIndicator color={c.brandNavy} />
                    <Text style={styles.waitingText}>
                      {t("sessionPreview.waitingForCoach", {
                        defaultValue: "Waiting for your coach to confirm this session…",
                      })}
                    </Text>
                  </View>
                  <Text style={styles.hint}>
                    {t("sessions.cancelBookingPolicy", {
                      defaultValue:
                        "You can cancel while your coach has not confirmed. A full refund is issued automatically.",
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

              {pending && !isTrainer && instant && !terminal ? (
                <View style={styles.waitingBox}>
                  <ActivityIndicator color={c.brandNavy} />
                  <Text style={styles.waitingText}>
                    {t("sessionPreview.waitingForCoach", {
                      defaultValue: "Waiting for your coach to confirm this session…",
                    })}
                  </Text>
                </View>
              ) : null}

              {!terminal ? (
              <Pressable style={styles.detailsLink} onPress={() => setDetailsOpen(true)}>
                <Text style={styles.detailsLinkText}>{t("sessions.actionModal.viewFullDetails")}</Text>
                <Ionicons name="chevron-forward" size={16} color={c.brandNavy} />
              </Pressable>
              ) : null}
            </View>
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
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  styles: ReturnType<typeof useStyles>;
  c: ReturnType<typeof useThemeColors>;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color={c.brandNavy} />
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
      },
      headerRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        paddingHorizontal: space.lg,
        marginBottom: space.md,
      },
      headerIcon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.brandNavy + "14",
        alignItems: "center",
        justifyContent: "center",
      },
      headerCopy: { flex: 1, gap: 6 },
      outcomeBanner: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginHorizontal: space.lg,
        marginBottom: space.md,
        padding: space.md,
        backgroundColor: palette.dangerSubtle,
        borderRadius: radii.md,
      },
      outcomeBannerText: { flex: 1 },
      outcomeBannerTitle: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.dangerText,
        textTransform: "uppercase",
        letterSpacing: 0.4,
      },
      outcomeBannerBody: { ...typography.bodyMd, color: palette.dangerText, marginTop: 2 },
      title: { ...typography.titleSm, color: palette.text },
      profileRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingHorizontal: space.lg,
        marginBottom: space.md,
      },
      avatarFallback: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { color: palette.brandTextOn, fontSize: 28, fontWeight: "700" },
      profileMeta: { flex: 1 },
      name: { ...typography.subtitle, color: palette.text, fontWeight: "700" },
      role: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      detailCard: {
        marginHorizontal: space.lg,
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
      detailLabel: { ...typography.caption, color: palette.textMuted, width: 48 },
      detailValue: { ...typography.bodySm, color: palette.text, flex: 1, fontWeight: "600" },
      hint: {
        ...typography.caption,
        color: palette.textMuted,
        marginHorizontal: space.lg,
        marginTop: space.md,
        lineHeight: 18,
      },
      actions: {
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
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
      dualTz: {
        ...typography.caption,
        color: palette.textMuted,
        marginTop: 4,
        marginBottom: 8,
        paddingHorizontal: 4,
      },
      detailsLink: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        marginTop: space.md,
        paddingVertical: space.sm,
      },
      detailsLinkText: { ...typography.bodySm, fontWeight: "600", color: palette.brandNavy },
    })
  );
}
