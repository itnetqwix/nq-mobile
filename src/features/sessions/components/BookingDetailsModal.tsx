import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, ImageWithSkeleton, Skeleton } from "../../../components/ui";
import { fetchSessionDetail } from "../../home/api/homeApi";
import { getS3ImageUrl } from "../../../lib/imageUtils";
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
import {
  formatEscrowStatusLabel,
  formatRefundStatusLabel,
} from "../../../lib/payments/paymentStatusLabels";
import {
  getViewerRatingSummary,
  hasViewerRated,
} from "../../../lib/sessions/sessionRatingUtils";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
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

type Props = {
  visible: boolean;
  session: any;
  isTrainer: boolean;
  accountType?: string | null;
  viewerTimezone?: string;
  onClose: () => void;
  onReportIssue?: () => void;
  onRateSession?: () => void;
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
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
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
  const avatar = getS3ImageUrl(other?.profile_picture);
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[overlay.backdrop, { justifyContent: "center", padding: space.lg }]}
        onPress={onClose}
      >
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {instant ? t("sessions.bookingDetails.instantTitle") : t("sessions.bookingDetails.sessionTitle")}
            </Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Icon name="close" size={24} color={c.textMuted} />
            </Pressable>
          </View>

          {loading ? <Skeleton height={3} radius={2} style={{ marginBottom: space.sm }} /> : null}

          <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
            <View style={styles.partyRow}>
              {avatar ? (
                <ImageWithSkeleton uri={avatar} width={56} height={56} borderRadius={28} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Icon name="person" size={28} color={c.textMuted} />
                </View>
              )}
              <View style={styles.partyText}>
                <Text style={styles.partyLabel}>
                  {isTrainer ? t("sessions.bookingDetails.trainee") : t("sessions.bookingDetails.coach")}
                </Text>
                <Text style={styles.partyName}>{otherName}</Text>
                {other?.email ? (
                  <Text style={styles.partyEmail}>{other.email}</Text>
                ) : null}
              </View>
            </View>

            <Section title={t("sessions.bookingDetails.schedule")} styles={styles}>
              <Row label={t("sessions.bookingDetails.date")} value={dateLabel} styles={styles} />
              <Row label={t("sessions.bookingDetails.time")} value={timeLabel || emDash} styles={styles} />
              <Row
                label={t("sessions.bookingDetails.requested")}
                value={fmtDate(merged.requested_at || merged.createdAt, emDash)}
                styles={styles}
              />
              {merged.duration_minutes ? (
                <Row
                  label={t("sessions.bookingDetails.duration")}
                  value={t("sessions.bookingDetails.durationValue", {
                    minutes: merged.duration_minutes,
                  })}
                  styles={styles}
                />
              ) : null}
              {dualTz ? <Text style={styles.tzLine}>{dualTz}</Text> : null}
            </Section>

            <Section title={t("sessions.bookingDetails.status")} styles={styles}>
              <Row
                label={t("sessions.bookingDetails.bookingStatus")}
                value={String(merged.status ?? emDash)}
                styles={styles}
              />
              {merged.instant_phase ? (
                <Row
                  label={t("sessions.bookingDetails.instantPhase")}
                  value={String(merged.instant_phase).replace(/_/g, " ")}
                  styles={styles}
                />
              ) : null}
              <Row
                label={t("sessions.bookingDetails.type")}
                value={
                  instant
                    ? t("sessions.bookingDetails.instantLesson")
                    : t("sessions.bookingDetails.scheduled")
                }
                styles={styles}
              />
            </Section>

            {outcomeLabel ? (
              <Section title={t("sessions.outcomeLabel")} styles={styles}>
                <Text style={styles.outcomeBody}>{outcomeLabel}</Text>
              </Section>
            ) : null}

            {(merged.accept_deadline_at ||
              merged.join_deadline_at ||
              merged.accepted_at ||
              merged.both_joined_at) && (
              <Section title={t("sessions.bookingDetails.instantTimeline")} styles={styles}>
                {merged.accept_deadline_at ? (
                  <Row
                    label={t("sessions.bookingDetails.acceptBy")}
                    value={fmtDate(merged.accept_deadline_at, emDash)}
                    styles={styles}
                  />
                ) : null}
                {merged.accepted_at ? (
                  <Row
                    label={t("sessions.bookingDetails.accepted")}
                    value={fmtDate(merged.accepted_at, emDash)}
                    styles={styles}
                  />
                ) : null}
                {merged.join_deadline_at ? (
                  <Row
                    label={t("sessions.bookingDetails.joinBy")}
                    value={fmtDate(merged.join_deadline_at, emDash)}
                    styles={styles}
                  />
                ) : null}
                {merged.both_joined_at ? (
                  <Row
                    label={t("sessions.bookingDetails.bothJoined")}
                    value={fmtDate(merged.both_joined_at, emDash)}
                    styles={styles}
                  />
                ) : null}
              </Section>
            )}

            {extensions.length > 0 ? (
              <Section title={t("sessions.bookingDetails.extensions")} styles={styles}>
                {Array.isArray(merged.extension_breakdown) &&
                merged.extension_breakdown.length > 0
                  ? merged.extension_breakdown.map((row: any, idx: number) => (
                      <View key={`ext-${row.extension_index ?? idx}`} style={styles.extensionRow}>
                        <Text style={styles.extensionTitle}>
                          {t("sessions.bookingDetails.extensionMinutes", { minutes: row.minutes })}
                        </Text>
                        <Text style={styles.extensionMeta}>
                          {formatExtensionBreakdownLine(row, isTrainer)}
                        </Text>
                      </View>
                    ))
                  : extensions.map((ext, idx) => (
                      <View key={`ext-${idx}`} style={styles.extensionRow}>
                        <Text style={styles.extensionTitle}>
                          {t("sessions.bookingDetails.extensionMinutes", { minutes: ext.minutes })}
                        </Text>
                        <Text style={styles.extensionMeta}>
                          {fmtMoney(ext.amount, emDash)} · {String(ext.status ?? emDash)}
                        </Text>
                      </View>
                    ))}
                {merged.total_extended_minutes ? (
                  <Text style={styles.extensionTotal}>
                    {t("sessions.bookingDetails.totalExtended", {
                      minutes: merged.total_extended_minutes,
                    })}
                  </Text>
                ) : null}
              </Section>
            ) : null}

            {/* ── Bill Summary (trainee-facing visual breakdown) ── */}
            {!isTrainer ? (
              <View style={{ marginTop: space.sm }}>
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
                {/* Refund / escrow status for trainee when relevant */}
                {(merged._refund?.status || merged.refund_status || refundReasonLabel || refundTransferLabel) ? (
                  <View style={{ marginTop: space.sm }}>
                    <Section title={t("sessions.bookingDetails.refund")} styles={styles}>
                      {merged._refund?.status || merged.refund_status ? (
                        <Row
                          label={t("sessions.bookingDetails.refundStatus")}
                          value={
                            formatRefundStatusLabel(
                              String(merged._refund?.status ?? merged.refund_status),
                              refundTransferLabel
                            ) ?? String(merged._refund?.status ?? merged.refund_status)
                          }
                          styles={styles}
                        />
                      ) : null}
                      {refundReasonLabel ? (
                        <Row
                          label={t("sessions.bookingDetails.reason")}
                          value={String(refundReasonLabel)}
                          styles={styles}
                        />
                      ) : null}
                      {typeof merged._refund?.amount === "number" ? (
                        <Row
                          label={t("sessions.bookingDetails.refundAmount", {
                            defaultValue: "Amount",
                          })}
                          value={`$${Number(merged._refund.amount).toFixed(2)}`}
                          styles={styles}
                        />
                      ) : null}
                      {refundTransferLabel ? (
                        <Row
                          label={t("sessions.bookingDetails.transfer")}
                          value={refundTransferLabel}
                          styles={styles}
                        />
                      ) : null}
                      {merged._refund?.expected_by ? (
                        <Row
                          label={t("sessions.bookingDetails.refundExpected", {
                            defaultValue: "Expected by",
                          })}
                          value={new Date(
                            String(merged._refund.expected_by)
                          ).toLocaleString()}
                          styles={styles}
                        />
                      ) : null}
                      {merged._refund?.failure_reason ||
                      merged._refund?.transfer?.failure_reason ? (
                        <Row
                          label={t("sessions.bookingDetails.refundFailure", {
                            defaultValue: "Issue",
                          })}
                          value={String(
                            merged._refund?.failure_reason ||
                              merged._refund?.transfer?.failure_reason
                          )}
                          styles={styles}
                        />
                      ) : null}
                    </Section>
                  </View>
                ) : null}
              </View>
            ) : (
              <Section title={t("sessions.bookingDetails.payment")} styles={styles}>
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
                  <Row
                    label={t("sessions.bookingDetails.coupon")}
                    value={merged.coupon_code}
                    styles={styles}
                  />
                ) : null}
              </Section>
            )}

            {ratings ? (
              <Section title={t("sessions.bookingDetails.ratings")} styles={styles}>
                {trainerRating != null ? (
                  <Row
                    label={t("sessions.bookingDetails.coachRating")}
                    value={t("sessions.bookingDetails.ratingValue", { rating: trainerRating })}
                    styles={styles}
                  />
                ) : null}
                {traineeRating != null ? (
                  <Row
                    label={t("sessions.bookingDetails.traineeRating")}
                    value={t("sessions.bookingDetails.ratingValue", { rating: traineeRating })}
                    styles={styles}
                  />
                ) : null}
                {ratingSummary ? (
                  <Row
                    label={t("sessions.bookingDetails.yourRating")}
                    value={ratingSummary}
                    styles={styles}
                  />
                ) : null}
                {(ratings?.trainee?.title || ratings?.trainee?.remarksInfo) ? (
                  <View style={{ marginTop: space.xs }}>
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
              </Section>
            ) : null}

            {tips.length > 0 || tipNote ? (
              <Section title="Tips" styles={styles}>
                {tips.map((tip) => (
                  <Row
                    key={tip.id}
                    label={isTrainer ? "Tip received" : "You tipped"}
                    value={`${formatMinor(isTrainer ? tip.trainerNetMinor : tip.tipMinor, tip.currency)} · ${fmtDate(tip.createdAt, emDash)}${tip.status === "refunded" ? " · Refunded" : ""}`}
                    styles={styles}
                  />
                ))}
                {tipNote ? <Text style={styles.tzLine}>{tipNote}</Text> : null}
              </Section>
            ) : null}

            <Text style={styles.bookingId}>
              {t("sessions.bookingDetails.bookingId", { id: sessionId })}
            </Text>

            {completed ? (
              <View style={styles.footerActions}>
                {!viewerRated && onRateSession ? (
                  <Button
                    label={t("sessions.bookingDetails.rateSession")}
                    leftIcon="star-outline"
                    onPress={onRateSession}
                  />
                ) : null}
                {transcriptionOn ? (
                  <Button
                    label="Lesson transcript"
                    variant="secondary"
                    leftIcon="document-text-outline"
                    onPress={() => setTranscriptOpen(true)}
                  />
                ) : null}
                {canTip ? (
                  <Button
                    label={tips.some((tip) => tip.status === "succeeded") ? "Send another tip" : "Send a tip"}
                    variant="secondary"
                    leftIcon="heart-outline"
                    onPress={() => setTipOpen(true)}
                  />
                ) : null}
                {onReportIssue ? (
                  <Button
                    label={t("sessions.bookingDetails.reportIssue")}
                    variant="secondary"
                    leftIcon="flag-outline"
                    onPress={onReportIssue}
                  />
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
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
    </Modal>
  );
}

function Section({
  title,
  children,
  styles,
}: {
  title: string;
  children: React.ReactNode;
  styles: ReturnType<typeof useStyles>;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Row({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof useStyles>;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{label}</Text>
      <Text style={styles.rowVal}>{value}</Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.lg,
        maxHeight: "88%",
        maxWidth: 420,
        width: "100%",
        alignSelf: "center",
      },
      scroll: { maxHeight: 520 },
      header: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: space.md,
      },
      title: { ...typography.titleSm, color: c.text },
      reviewTitle: { ...typography.label, color: c.text, fontWeight: "600" },
      reviewBody: { ...typography.bodySm, color: c.textSecondary, marginTop: 2, lineHeight: 20 },
      partyRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: space.md },
      partyText: { flex: 1 },
      partyLabel: { ...typography.caption, color: c.textMuted },
      partyName: { ...typography.titleSm, color: c.text },
      partyEmail: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      avatarPlaceholder: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: c.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      section: { marginTop: space.md, gap: 8 },
      sectionTitle: {
        ...typography.caption,
        color: c.brandNavy,
        fontWeight: "700",
        textTransform: "uppercase",
        letterSpacing: 0.5,
      },
      outcomeBody: { ...typography.bodyMd, color: c.dangerText },
      row: { flexDirection: "row", gap: 12 },
      rowKey: { width: 120, ...typography.bodyMd, fontWeight: "600", color: c.iconPrimary },
      rowVal: { flex: 1, ...typography.bodyMd, color: c.text },
      tzLine: { ...typography.caption, color: c.textMuted },
      extensionRow: { marginBottom: 6 },
      extensionTitle: { ...typography.bodyMd, fontWeight: "700", color: c.text },
      extensionMeta: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      extensionTotal: {
        ...typography.caption,
        color: c.brandNavy,
        fontWeight: "600",
        marginTop: 4,
      },
      bookingId: {
        ...typography.caption,
        color: c.textMuted,
        marginTop: space.lg,
      },
      footerActions: { gap: space.sm, marginTop: space.md, marginBottom: space.sm },
    })
  );
}
