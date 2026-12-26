import React, { useEffect, useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, CloseButton, Skeleton } from "../../../components/ui";
import { ActionList, DetailLine, DetailSection, SessionHero, type SessionAction } from "./SessionDetailParts";
import { fetchSessionDetail } from "../../home/api/homeApi";
import {
  formatSessionWhen,
  getOtherParty,
  getSessionOutcomeI18nKey,
  isInstantLesson,
  normalizeSessionStatus,
} from "../../../lib/sessions/sessionUtils";
import { getRefundReasonI18nKey } from "../../../lib/sessions/refundReasonLabels";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { formatDualTimezoneLine } from "../../../lib/sessions/formatDualTimezone";
import { formatRefundTransferLabel } from "../../../lib/sessions/refundTransferLabel";
import { formatRefundStatusLabel } from "../../../lib/payments/paymentStatusLabels";
import {
  getViewerRatingSummary,
  hasViewerRated,
} from "../../../lib/sessions/sessionRatingUtils";
import {
  pageSheetKeyboardOffset,
  pageSheetPaddingBottom,
  pageSheetPaddingTop,
} from "../../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { SessionBillSummary } from "./SessionBillSummary";
import { ReviewReplyThread } from "../../dashboard/components/ReviewReplyThread";
import { TrainerEarningsBreakdown } from "../../payments/TrainerEarningsBreakdown";
import { Icon } from "@/components/ui";
import { FLAGS, useFeatureFlag } from "../../../lib/featureFlags";
import { TipSheet } from "../../tips/TipSheet";
import { TranscriptSheet } from "../../tips/TranscriptSheet";
import { fetchSessionTips, formatMinor, type SessionTip } from "../../tips/tipsApi";
import { canSendTip, tipBlockedNote } from "../../tips/tipEligibility";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateSessionsNow } from "../../../lib/queryInvalidation";
import {
  billExtensionsFromDetail,
  formatExtensionBreakdownLine,
  holdLegsWithMinutes,
  sessionBillChargeTotal,
} from "../../payments/extensionHistory";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

type Props = {
  visible: boolean;
  session: any;
  isTrainer: boolean;
  accountType?: string | null;
  viewerTimezone?: string;
  onClose: () => void;
  onReportIssue?: () => void;
  onRateSession?: () => void;
  /** Popups opened from this sheet. iOS only presents them when declared inside it. */
  children?: React.ReactNode;
};

function fmtDate(v: string | Date | null | undefined, emDash: string) {
  if (!v) return emDash;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return emDash;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function fmtMoney(amount: unknown, emDash: string) {
  if (amount == null || amount === "") return emDash;
  const n = Number(amount);
  if (Number.isNaN(n)) return String(amount);
  return `$${n.toFixed(2)}`;
}

export function BookingDetailsModal({
  visible,
  session,
  isTrainer,
  viewerTimezone,
  onClose,
  onReportIssue,
  onRateSession,
  children,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const emDash = t("sessions.bookingDetails.emDash");
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [tips, setTips] = useState<SessionTip[]>([]);
  const [tipsVersion, setTipsVersion] = useState(0);
  const queryClient = useQueryClient();
  const transcriptionOn = useFeatureFlag(FLAGS.lessonTranscription);

  const sessionId = String(session?._id ?? session?.id ?? "");

  useEffect(() => {
    if (!visible || !sessionId) return;
    let cancelled = false;
    fetchSessionTips(sessionId)
      .then((rows) => {
        if (!cancelled) setTips(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setTips([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, sessionId, tipsVersion]);

  useEffect(() => {
    if (!visible || !sessionId) return;
    let cancelled = false;
    setLoading(true);
    fetchSessionDetail(sessionId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, sessionId]);

  const merged = useMemo(() => {
    const s = detail?.session ?? {};
    return {
      ...session,
      ...s,
      trainer_info: detail?.trainer
        ? { ...session?.trainer_info, ...detail.trainer }
        : session?.trainer_info,
      trainee_info: detail?.trainee
        ? { ...session?.trainee_info, ...detail.trainee }
        : session?.trainee_info,
      _escrow: detail?.escrow ?? session?._escrow,
      _refund: detail?.refund ?? session?._refund,
      payment_summary: detail?.payment_summary ?? session?.payment_summary,
      extension_breakdown: detail?.extension_breakdown ?? session?.extension_breakdown,
      escrow_holds: detail?.escrow_holds ?? session?.escrow_holds,
    };
  }, [session, detail]);

  if (!session) return null;

  const other = getOtherParty(merged, isTrainer);
  const otherName = other?.fullname || other?.fullName || (isTrainer ? t("sessions.bookingDetails.trainee") : t("sessions.bookingDetails.coach"));
  const { dateLabel, timeLabel } = formatSessionWhen(merged);
  const coachTz =
    merged.trainer_info?.extraInfo?.availabilityInfo?.timeZone ||
    merged.trainer_info?.time_zone ||
    merged.trainer_timezone;
  const dualTz = formatDualTimezoneLine(
    merged.start_time || merged.booked_date,
    coachTz,
    viewerTimezone
  );
  const instant = isInstantLesson(merged);
  const escrow = merged._escrow;
  const completed = normalizeSessionStatus(merged.status) === "completed";
  const outcomeKey = getSessionOutcomeI18nKey(merged);
  const outcomeLabel = outcomeKey ? t(outcomeKey as any) : null;
  const refundReasonRaw =
    merged._refund?.reason ?? merged.refund_reason ?? merged.refundReason ?? null;
  const refundReasonKey = getRefundReasonI18nKey(refundReasonRaw);
  const refundReasonLabel = refundReasonKey
    ? t(refundReasonKey as any)
    : merged._refund?.reason_label ?? merged.refund_reason_label ?? refundReasonRaw;
  const viewerRated = hasViewerRated(merged, isTrainer);
  const ratingSummary = getViewerRatingSummary(merged, isTrainer);
  const refundTransferLabel = formatRefundTransferLabel(merged._refund?.transfer);
  const extensions = billExtensionsFromDetail(
    merged.extension_breakdown,
    Array.isArray(merged.extensions) ? merged.extensions : [],
    isTrainer
  );
  const traineeChargeTotal = sessionBillChargeTotal({
    displayAmountTrainee: merged.payment_summary?.displayAmountTrainee,
    primaryEscrowChargeDollars:
      merged._escrow?.charge_total_minor != null
        ? merged._escrow.charge_total_minor / 100
        : null,
    extensionCount: extensions.length,
  });

  const ratings = merged.ratings;
  const trainerRating =
    ratings?.trainer?.sessionRating ?? ratings?.trainer_rating ?? null;
  const traineeRating =
    ratings?.trainee?.sessionRating ?? ratings?.trainee_rating ?? null;
  const canTip = canSendTip(merged, isTrainer);
  const tipNote = completed ? tipBlockedNote(merged, isTrainer) : null;

  const actions: SessionAction[] = [];
  if (completed) {
    if (canTip) {
      actions.push({
        key: "tip",
        icon: "heart-outline",
        label: tips.some((tip) => tip.status === "succeeded") ? "Send another tip" : "Send a tip",
        onPress: () => setTipOpen(true),
      });
    }
    if (transcriptionOn) {
      actions.push({
        key: "transcript",
        icon: "document-text-outline",
        label: "Lesson transcript",
        onPress: () => setTranscriptOpen(true),
      });
    }
    if (onReportIssue) {
      actions.push({
        key: "report",
        icon: "flag-outline",
        label: t("sessions.bookingDetails.reportIssue"),
        onPress: onReportIssue,
      });
    }
  }
  const showRate = completed && !viewerRated && !!onRateSession;
  const refundStatus = merged._refund?.status ?? merged.refund_status;
  const refundFailure = merged._refund?.failure_reason || merged._refund?.transfer?.failure_reason;
  const hasRefund = !!(refundStatus || refundReasonLabel || refundTransferLabel);
  const timeline = [
    ["requested", merged.requested_at || merged.createdAt],
    ["acceptBy", merged.accept_deadline_at],
    ["accepted", merged.accepted_at],
    ["joinBy", merged.join_deadline_at],
    ["bothJoined", merged.both_joined_at],
  ].filter(([, at]) => !!at);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardLiftView style={styles.page} keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}>
        <View style={[styles.page, { paddingTop: pageSheetPaddingTop(insets) }]}>
          <View style={styles.header}>
            <AppText variant="titleMd" accessibilityRole="header" style={styles.title}>
              {instant ? t("sessions.bookingDetails.instantTitle") : t("sessions.bookingDetails.sessionTitle")}
            </AppText>
            <CloseButton onPress={onClose} />
          </View>

          {loading ? <Skeleton height={3} radius={2} /> : null}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, { paddingBottom: pageSheetPaddingBottom(insets, space.lg) }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
            {outcomeLabel ? (
              <View style={styles.outcome}>
                <Icon name="alert-circle" size={18} color={c.dangerText} />
                <Text style={styles.outcomeBody}>{outcomeLabel}</Text>
              </View>
            ) : null}

            <SessionHero
              name={otherName}
              role={isTrainer ? t("sessions.bookingDetails.trainee") : t("sessions.bookingDetails.coach")}
              photo={other?.profile_picture}
              date={dateLabel}
              time={[
                timeLabel,
                merged.duration_minutes
                  ? t("sessions.bookingDetails.durationValue", { minutes: merged.duration_minutes })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              timezoneLine={dualTz}
            />
            {other?.email ? <Text style={styles.note}>{other.email}</Text> : null}

            {!isTrainer ? (
              <View style={styles.bill}>
                  <SessionBillSummary
                    sessionAmount={
                      escrow?.session_subtotal_minor != null
                        ? escrow.session_subtotal_minor / 100
                        : Number(merged.amount ?? 0)
                    }
                    durationMinutes={merged.duration_minutes ?? null}
                    platformFee={
                      escrow?.trainee_platform_fee_minor
                        ? escrow.trainee_platform_fee_minor / 100
                        : null
                    }
                    serviceFee={
                      escrow?.trainer_platform_fee_minor
                        ? escrow.trainer_platform_fee_minor / 100
                        : null
                    }
                    surge={escrow?.surge_minor ? escrow.surge_minor / 100 : null}
                    processingFee={
                      escrow?.processing_fee_minor
                        ? escrow.processing_fee_minor / 100
                        : null
                    }
                    tax={escrow?.tax_minor ? escrow.tax_minor / 100 : null}
                    promoDiscount={
                      merged.promo_discount_applied
                        ? Number(merged.promo_discount_applied)
                        : merged.discount_applied
                          ? Number(merged.discount_applied)
                          : null
                    }
                    promoCode={merged.coupon_code ?? null}
                    referralDiscount={
                      merged.referral_discount_applied
                        ? Number(merged.referral_discount_applied)
                        : null
                    }
                    extensions={extensions}
                    chargeTotal={traineeChargeTotal}
                  />
              </View>
            ) : (
              <DetailSection title={t("sessions.bookingDetails.payment")}>
                  <TrainerEarningsBreakdown
                    data={
                      detail?.trainer_earnings_breakdown ??
                      (escrow
                        ? {
                            sessionSubtotalCents: escrow.session_subtotal_minor,
                            surgeCents: escrow.surge_minor,
                            commissionRate: escrow.commission_rate,
                            commissionCents: escrow.platform_fee_minor,
                            trainerPlatformFeeCents: escrow.trainer_platform_fee_minor,
                            trainerNetCents: escrow.trainer_net_minor,
                            escrowStatus: escrow.status,
                            holdCount: escrow.hold_count,
                          }
                        : null)
                    }
                    holds={holdLegsWithMinutes(merged.escrow_holds, merged.extension_breakdown)}
                  />
                {merged.coupon_code ? (
                  <DetailLine label={t("sessions.bookingDetails.coupon")} value={merged.coupon_code} />
                ) : null}
              </DetailSection>
            )}

            {!isTrainer && hasRefund ? (
              <DetailSection title={t("sessions.bookingDetails.refund")}>
                {refundStatus ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.refundStatus")}
                    value={
                      formatRefundStatusLabel(String(refundStatus), refundTransferLabel) ?? String(refundStatus)
                    }
                  />
                ) : null}
                {typeof merged._refund?.amount === "number" ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.refundAmount", { defaultValue: "Amount" })}
                    value={`$${Number(merged._refund.amount).toFixed(2)}`}
                  />
                ) : null}
                {refundReasonLabel ? (
                  <DetailLine label={t("sessions.bookingDetails.reason")} value={String(refundReasonLabel)} />
                ) : null}
                {refundTransferLabel ? (
                  <DetailLine label={t("sessions.bookingDetails.transfer")} value={refundTransferLabel} />
                ) : null}
                {merged._refund?.expected_by ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.refundExpected", { defaultValue: "Expected by" })}
                    value={new Date(String(merged._refund.expected_by)).toLocaleString()}
                  />
                ) : null}
                {refundFailure ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.refundFailure", { defaultValue: "Issue" })}
                    value={String(refundFailure)}
                  />
                ) : null}
              </DetailSection>
            ) : null}

            {extensions.length > 0 ? (
              <DetailSection title={t("sessions.bookingDetails.extensions")}>
                {Array.isArray(merged.extension_breakdown) && merged.extension_breakdown.length > 0
                  ? merged.extension_breakdown.map((row: any, idx: number) => (
                      <DetailLine
                        key={`ext-${row.extension_index ?? idx}`}
                        label={t("sessions.bookingDetails.extensionMinutes", { minutes: row.minutes })}
                        value={formatExtensionBreakdownLine(row, isTrainer)}
                      />
                    ))
                  : extensions.map((ext, idx) => (
                      <DetailLine
                        key={`ext-${idx}`}
                        label={t("sessions.bookingDetails.extensionMinutes", { minutes: ext.minutes })}
                        value={`${fmtMoney(ext.amount, emDash)} · ${String(ext.status ?? emDash)}`}
                      />
                    ))}
                {merged.total_extended_minutes ? (
                  <Text style={styles.total}>
                    {t("sessions.bookingDetails.totalExtended", { minutes: merged.total_extended_minutes })}
                  </Text>
                ) : null}
              </DetailSection>
            ) : null}

            {ratings ? (
              <DetailSection title={t("sessions.bookingDetails.ratings")}>
                {trainerRating != null ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.coachRating")}
                    value={t("sessions.bookingDetails.ratingValue", { rating: trainerRating })}
                  />
                ) : null}
                {traineeRating != null ? (
                  <DetailLine
                    label={t("sessions.bookingDetails.traineeRating")}
                    value={t("sessions.bookingDetails.ratingValue", { rating: traineeRating })}
                  />
                ) : null}
                {ratingSummary ? (
                  <DetailLine label={t("sessions.bookingDetails.yourRating")} value={ratingSummary} />
                ) : null}
                {ratings?.trainee?.title || ratings?.trainee?.remarksInfo ? (
                  <View>
                    {ratings.trainee.title ? <Text style={styles.reviewTitle}>{ratings.trainee.title}</Text> : null}
                    {ratings.trainee.remarksInfo ? (
                      <Text style={styles.reviewBody}>{ratings.trainee.remarksInfo}</Text>
                    ) : null}
                  </View>
                ) : null}
                  {traineeRating != null ? (
                    <ReviewReplyThread
                      sessionId={sessionId}
                      replies={ratings?.trainee?.replies ?? []}
                      viewerRole={isTrainer ? "trainer" : "trainee"}
                      onPosted={(replies) =>
                        setDetail((prev: any) => {
                          const base = prev?.session ?? merged;
                          return {
                            ...(prev ?? {}),
                            session: {
                              ...base,
                              ratings: {
                                ...base?.ratings,
                                trainee: { ...base?.ratings?.trainee, replies },
                              },
                            },
                          };
                        })
                      }
                    />
                  ) : null}
              </DetailSection>
            ) : null}

            {tips.length > 0 || tipNote ? (
              <DetailSection title="Tips">
                {tips.map((tip) => (
                  <DetailLine
                    key={tip.id}
                    label={isTrainer ? "Tip received" : "You tipped"}
                    value={`${formatMinor(isTrainer ? tip.trainerNetMinor : tip.tipMinor, tip.currency)} · ${fmtDate(tip.createdAt, emDash)}${tip.status === "refunded" ? " · Refunded" : ""}`}
                  />
                ))}
                {tipNote ? <Text style={styles.reviewBody}>{tipNote}</Text> : null}
              </DetailSection>
            ) : null}

            <ActionList actions={actions} />

            <DetailSection title={t("sessions.bookingDetails.bookingInfo")}>
              <DetailLine label={t("sessions.bookingDetails.bookingStatus")} value={String(merged.status ?? emDash)} />
              <DetailLine
                label={t("sessions.bookingDetails.type")}
                value={
                  instant ? t("sessions.bookingDetails.instantLesson") : t("sessions.bookingDetails.scheduled")
                }
              />
              {merged.instant_phase ? (
                <DetailLine
                  label={t("sessions.bookingDetails.instantPhase")}
                  value={String(merged.instant_phase).replace(/_/g, " ")}
                />
              ) : null}
              {timeline.map(([key, at]) => (
                <DetailLine
                  key={String(key)}
                  label={t(`sessions.bookingDetails.${key}` as any)}
                  value={fmtDate(at as string, emDash)}
                />
              ))}
            </DetailSection>

            <Text style={styles.bookingId} selectable>
              {t("sessions.bookingDetails.bookingId", { id: sessionId })}
            </Text>
          </ScrollView>

          {showRate ? (
            <View style={[styles.footer, { paddingBottom: pageSheetPaddingBottom(insets, space.sm) }]}>
              <Button
                size="lg"
                label={t("sessions.bookingDetails.rateSession")}
                leftIcon="star-outline"
                onPress={onRateSession}
              />
            </View>
          ) : null}
        </View>
      </KeyboardLiftView>
      <TipSheet
        visible={tipOpen}
        sessionId={sessionId}
        trainerName={otherName}
        onClose={() => setTipOpen(false)}
        onTipped={() => {
          setTipsVersion((v) => v + 1);
          invalidateSessionsNow(queryClient);
        }}
      />
      <TranscriptSheet
        visible={transcriptOpen}
        bookingId={sessionId}
        peerName={otherName}
        onClose={() => setTranscriptOpen(false)}
      />
      {children}
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      page: { flex: 1, backgroundColor: c.surface },
      header: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
      },
      title: { flex: 1 },
      scroll: { flex: 1 },
      content: { paddingTop: space.sm },
      outcome: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.lg,
        marginBottom: space.smd,
        padding: space.smd,
        borderRadius: radii.md,
        backgroundColor: c.dangerSubtle,
      },
      outcomeBody: { ...typography.bodyMdStrong, color: c.dangerText, flex: 1 },
      note: {
        ...typography.caption,
        color: c.textMuted,
        marginHorizontal: space.lg,
        marginTop: space.sm,
      },
      bill: { marginHorizontal: space.lg, marginTop: space.md },
      total: { ...typography.captionStrong, color: c.text, textAlign: "right" },
      reviewTitle: { ...typography.label, color: c.text },
      reviewBody: { ...typography.bodySm, color: c.textSecondary, marginTop: 2 },
      bookingId: {
        ...typography.caption,
        color: c.textMuted,
        textAlign: "center",
        marginTop: space.lg,
        marginHorizontal: space.lg,
      },
      footer: {
        paddingHorizontal: space.lg,
        paddingTop: space.smd,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },
    })
  );
}
