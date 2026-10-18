import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import React, { useMemo } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Pill, TransactionDetailSkeleton } from "../../../components/ui";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { MenuStackParamList } from "../../../navigation/types";
import {
  fetchBookingDetail,
  fetchRefundTimeline,
  fetchWalletTransactionDetail,
  type RefundTimelineEvent,
} from "../../wallet/walletApi";
import { useCurrencyFormatter } from "../../../lib/intl";
import { queryKeys } from "../../../lib/queryKeys";
import { SessionTimelineCard } from "../../support/SessionTimelineCard";
import { TraineeChargeBreakdown } from "../../payments/TraineeChargeBreakdown";
import { TrainerEarningsBreakdown } from "../../payments/TrainerEarningsBreakdown";
import { formatExtensionBreakdownLine, holdLegsWithMinutes } from "../../payments/extensionHistory";
import { formatRefundTransferLabel } from "../../../lib/sessions/refundTransferLabel";
import { formatHm12 } from "../../../lib/sessions/sessionUtils";
import { formatRefundStatusLabel } from "../../../lib/payments/paymentStatusLabels";
import { buildPaymentReceiptText } from "../../wallet/lib/buildPaymentReceiptText";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import { Icon } from "@/components/ui";

type Props = NativeStackScreenProps<MenuStackParamList, "TransactionDetail">;

/**
 * Friendly label for a timeline event `type`. Adding a new event server-side
 * means a single line here; missing types still render the raw token so
 * we never blank-out a section while waiting on copy.
 */
function timelineLabel(
  type: string,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  switch (type) {
    case "charge":
      return t("transactionDetail.timeline.charge");
    case "refund-initiated":
      return t("transactionDetail.timeline.refundInitiated");
    case "refund-bank":
      return t("transactionDetail.timeline.refundBank");
    case "refund-completed":
      return t("transactionDetail.timeline.refundCompleted");
    case "withdrawal-bank":
      return t("transactionDetail.timeline.withdrawalBank");
    case "payout-paid":
      return t("transactionDetail.timeline.payoutPaid");
    case "topup-pending":
      return t("transactionDetail.timeline.topupPending");
    case "topup-succeeded":
      return t("transactionDetail.timeline.topupSucceeded");
    default:
      return type.replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
  }
}

/**
 * Step in the visible refund/payment progress strip. Each step renders
 * as a dot with a label and (optional) timestamp; completed steps are
 * filled in brand colour, active is outlined, pending is muted.
 *
 * Backend `type` strings drive which step group we belong to — we treat
 * anything starting with `refund-` as a refund event so future granular
 * states (`refund-rejected`, `refund-partial`) automatically appear in
 * the strip without a frontend deploy.
 */
type TimelineStepStatus = "completed" | "active" | "pending" | "failed";

export function TransactionDetailScreen({ navigation, route }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const fmt = useCurrencyFormatter();
  const styles = useTransactionDetailStyles();

  function DetailRow({ label, value }: { label: string; value?: string | null }) {
    if (!value) return null;
    return (
      <View style={styles.row}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
    );
  }

  const { bookingId, ledgerEntryId } = route.params;
  const timelineKey = ledgerEntryId ?? bookingId ?? "";

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.transactions.detail(bookingId, ledgerEntryId),
    queryFn: async () => {
      if (ledgerEntryId) return fetchWalletTransactionDetail(ledgerEntryId);
      if (bookingId) return fetchBookingDetail(bookingId);
      throw new Error("Missing transaction reference");
    },
    enabled: !!(bookingId || ledgerEntryId),
  });

  /**
   * Refund / payment timeline. Tolerates a 404 / network failure by
   * returning `events: []` — the UI hides the section when empty so a
   * missing endpoint doesn't break the rest of the screen.
   */
  const { data: timelineData } = useQuery({
    queryKey: queryKeys.wallet.refundTimeline(timelineKey),
    queryFn: () => fetchRefundTimeline(timelineKey),
    enabled: !!timelineKey,
    staleTime: 30_000,
  });

  /**
   * Synthesise a fallback timeline from the booking / ledger payload when
   * the dedicated endpoint hasn't returned events. This lets us show a
   * useful "charged → refund initiated → received" strip even on
   * backends that haven't shipped `/wallet/transactions/:id/timeline`.
   */
  const synthesizedTimeline = useMemo<RefundTimelineEvent[]>(() => {
    if (!data) return [];
    const events: RefundTimelineEvent[] = [];
    const createdAt =
      data.timeline?.createdAt ?? data.createdAt ?? data.session?.booked_date;
    if (createdAt) {
      events.push({ type: "charge", timestamp: createdAt, status: "completed" });
    }
    const refundStatus = String(
      data.timeline?.refund_status ?? data.refund_status ?? ""
    ).toLowerCase();
    if (refundStatus) {
      const refundInitiatedAt = data.timeline?.refund_initiated_at ?? data.refund_initiated_at;
      if (refundInitiatedAt || refundStatus.includes("init") || refundStatus.includes("pending")) {
        events.push({
          type: "refund-initiated",
          timestamp: refundInitiatedAt ?? null,
          status: refundStatus.includes("complete") ? "completed" : "pending",
        });
      }
      if (refundStatus.includes("bank") || refundStatus.includes("processing")) {
        events.push({ type: "refund-bank", timestamp: null, status: "active" });
      }
      if (refundStatus.includes("complete") || refundStatus.includes("received") || refundStatus.includes("succeeded")) {
        const completedAt = data.timeline?.refund_completed_at ?? data.refund_completed_at;
        events.push({ type: "refund-completed", timestamp: completedAt ?? null, status: "completed" });
      }
    }
    return events;
  }, [data]);

  const events = (timelineData?.events && timelineData.events.length > 0)
    ? timelineData.events
    : synthesizedTimeline;

  const supportBookingId =
    data?.support?.booking_id ?? bookingId ?? data?.booking_id ?? undefined;

  const chargeTotal =
    data?.amounts?.charge_total ??
    data?.summary?.charge_total ??
    data?.payment_summary?.displayAmountTrainee;
  const sessionSubtotal =
    data?.amounts?.session_subtotal ?? data?.summary?.session_subtotal;
  const amount =
    data?.amounts?.amount ??
    data?.summary?.amount ??
    (isTrainer
      ? data?.amounts?.trainer_net ?? data?.summary?.trainer_net
      : chargeTotal);
  const status = data?.status ?? data?.summary?.status;
  const paymentMethod =
    data?.payment?.method_label ??
    data?.payment_summary?.methodLabel ??
    data?.payment?.method;
  const showSessionSubtotal =
    !isTrainer &&
    typeof sessionSubtotal === "number" &&
    typeof chargeTotal === "number" &&
    Math.abs(sessionSubtotal - chargeTotal) > 0.009;

  const copyId = async () => {
    const id = data?.payment?.transaction_id ?? supportBookingId;
    if (!id) return;
    await Share.share({ message: String(id) });
  };

  const shareReceipt = async () => {
    const currency =
      data?.currency ?? data?.amounts?.currency ?? data?.payment_summary?.currency ?? "USD";
    const receipt = buildPaymentReceiptText(
      {
        role: isTrainer ? "trainer" : "trainee",
        currency,
        transactionId: data?.payment?.transaction_id ?? supportBookingId ?? ledgerEntryId,
        paymentMethod: paymentMethod ? String(paymentMethod) : null,
        status: status ? String(status) : null,
        session: data.session ?? null,
        parties: data.parties ?? null,
        traineeBreakdown: !isTrainer ? data.payment_summary ?? null : null,
        trainerBreakdown: isTrainer ? data.trainer_earnings_breakdown ?? null : null,
        trainerNetMinor: isTrainer
          ? Math.round((data?.amounts?.trainer_net ?? 0) * 100)
          : undefined,
        holds: data.escrow_holds ?? null,
      },
      fmt
    );
    await Share.share({ message: receipt, title: t("transactionDetail.shareReceiptTitle") });
  };

  const reportIssue = () => {
    const subject = t("transactionDetail.reportSubject", { id: supportBookingId ?? "" });
    const description = [
      t("transactionDetail.reportLineId", { id: data?.payment?.transaction_id ?? supportBookingId ?? "—" }),
      t("transactionDetail.reportLineAmount", { amount: amount?.toFixed?.(2) ?? amount ?? "—" }),
      t("transactionDetail.reportLineStatus", { status: status ?? "—" }),
      t("transactionDetail.reportLineMethod", { method: paymentMethod ?? "—" }),
    ].join("\n");
    navigation.navigate("ReportIssue", {
      bookingId: supportBookingId,
      prefillSubject: subject,
      prefillDescription: description,
    });
  };

  if (isLoading) {
    return <TransactionDetailSkeleton />;
  }

  if (error || !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{t("transactionDetail.loadError")}</Text>
      </View>
    );
  }

  const session = data.session;
  const parties = data.parties;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.summaryCard}>
        <Text style={styles.amountLabel}>
          {isTrainer ? t("transactionDetail.youEarn") : t("transactionDetail.totalPaid")}
        </Text>
        <Text style={styles.amountValue}>
          {fmt(typeof amount === "number" ? amount : Number(amount ?? 0), {
            currency: data?.currency ?? data?.amounts?.currency ?? data?.payment_summary?.currency,
          })}
        </Text>
        {showSessionSubtotal ? (
          <Text style={styles.amountSub}>
            {t("transactionDetail.sessionPrice", {
              amount: fmt(sessionSubtotal!, {
                currency: data?.currency ?? data?.amounts?.currency ?? data?.payment_summary?.currency,
              }),
            })}
          </Text>
        ) : null}
        {status ? <Pill label={String(status)} tone="neutral" /> : null}
      </View>

      <Text style={styles.sectionTitle}>{t("transactionDetail.sessionSection")}</Text>
      <View style={styles.card}>
        <DetailRow
          label={t("transactionDetail.date")}
          value={
            session?.booked_date
              ? new Date(session.booked_date).toLocaleDateString()
              : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.time")}
          value={
            session?.session_start_time && session?.session_end_time
              ? `${formatHm12(String(session.session_start_time))} – ${formatHm12(String(session.session_end_time))}`
              : undefined
          }
        />
        <DetailRow label={t("transactionDetail.trainer")} value={parties?.trainer_name} />
        <DetailRow label={t("transactionDetail.trainee")} value={parties?.trainee_name} />
        <DetailRow label={t("transactionDetail.status")} value={session?.status ? String(session.status) : undefined} />
        <DetailRow
          label={t("transactionDetail.extended", { defaultValue: "Extended" })}
          value={
            session?.total_extended_minutes
              ? `+${session.total_extended_minutes} min`
              : undefined
          }
        />
      </View>

      {supportBookingId ? (
        <SessionTimelineCard bookingId={String(supportBookingId)} />
      ) : null}

      <Text style={styles.sectionTitle}>{t("transactionDetail.paymentSection")}</Text>
      <View style={styles.card}>
        <DetailRow
          label={t("transactionDetail.method")}
          value={
            data.payment?.card_label
              ? String(data.payment.card_label)
              : paymentMethod
                ? String(paymentMethod)
                : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.cardNetwork", { defaultValue: "Card network" })}
          value={
            data.payment?.card_brand
              ? String(data.payment.card_brand).toUpperCase()
              : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.last4", { defaultValue: "Last 4" })}
          value={
            data.payment?.card_last4
              ? `•••• ${data.payment.card_last4}`
              : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.cardholder", { defaultValue: "Cardholder" })}
          value={data.payment?.cardholder_name || undefined}
        />
        <DetailRow
          label={t("transactionDetail.fees", { defaultValue: "Fees" })}
          value={
            typeof data.amounts?.fees === "number" && data.amounts.fees > 0
              ? fmt(data.amounts.fees, {
                  currency:
                    data?.currency ??
                    data?.amounts?.currency ??
                    data?.payment_summary?.currency,
                })
              : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.tax", { defaultValue: "Tax" })}
          value={
            typeof data.amounts?.tax === "number" && data.amounts.tax > 0
              ? fmt(data.amounts.tax, {
                  currency:
                    data?.currency ??
                    data?.amounts?.currency ??
                    data?.payment_summary?.currency,
                })
              : undefined
          }
        />
        <DetailRow
          label={t("transactionDetail.currency", { defaultValue: "Currency" })}
          value={data.amounts?.currency || data.currency || undefined}
        />
        <DetailRow
          label={t("transactionDetail.paymentIntent")}
          value={data.payment?.payment_intent_id}
        />
        <DetailRow
          label={t("transactionDetail.chargeId", { defaultValue: "Charge ID" })}
          value={data.payment?.charge_id || undefined}
        />
        <Pressable onPress={copyId} style={styles.copyRow}>
          <DetailRow
            label={t("transactionDetail.transactionId")}
            value={data.payment?.transaction_id ?? supportBookingId}
          />
          <Icon name="copy-outline" size={18} color={c.iconPrimary} />
        </Pressable>
      </View>

      {data.refund?.status || data.timeline?.refund_status ? (
        <>
          <Text style={styles.sectionTitle}>
            {t("transactionDetail.refundSection", { defaultValue: "Refund" })}
          </Text>
          <View style={styles.card}>
            <DetailRow
              label={t("transactionDetail.refundStatus", { defaultValue: "Status" })}
              value={
                formatRefundStatusLabel(
                  String(data.refund?.status ?? data.timeline?.refund_status),
                  formatRefundTransferLabel(data.refund?.transfer)
                ) ??
                String(data.refund?.status ?? data.timeline?.refund_status)
              }
            />
            <DetailRow
              label={t("transactionDetail.refundReason", { defaultValue: "Reason" })}
              value={data.refund?.reason_label || data.refund?.reason || undefined}
            />
            <DetailRow
              label={t("transactionDetail.refundAmount", { defaultValue: "Amount" })}
              value={
                typeof data.refund?.amount === "number"
                  ? fmt(data.refund.amount, {
                      currency:
                        data?.currency ??
                        data?.amounts?.currency ??
                        data?.payment_summary?.currency,
                    })
                  : undefined
              }
            />
            <DetailRow
              label={t("transactionDetail.refundDestination", {
                defaultValue: "Destination",
              })}
              value={
                formatRefundTransferLabel(data.refund?.transfer) ||
                data.refund?.destination ||
                undefined
              }
            />
            <DetailRow
              label={t("transactionDetail.refundExpected", {
                defaultValue: "Expected by",
              })}
              value={
                data.refund?.expected_by
                  ? new Date(String(data.refund.expected_by)).toLocaleString()
                  : undefined
              }
            />
            <DetailRow
              label={t("transactionDetail.refundFailure", {
                defaultValue: "Failure",
              })}
              value={
                data.refund?.failure_reason ||
                data.refund?.transfer?.failure_reason ||
                undefined
              }
            />
          </View>
        </>
      ) : null}

      {Array.isArray(data.extension_breakdown) && data.extension_breakdown.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>
            {t("transactionDetail.extensionsSection", { defaultValue: "Extensions" })}
          </Text>
          <View style={styles.card}>
            {data.extension_breakdown.map((row: any, idx: number) => (
              <DetailRow
                key={`${row.extension_index ?? idx}-${row.request_id ?? ""}`}
                label={t("transactionDetail.extensionN", {
                  defaultValue: "Extension {{n}}",
                  n: (row.extension_index ?? idx) + 1,
                })}
                value={formatExtensionBreakdownLine(row, isTrainer)}
              />
            ))}
          </View>
        </>
      ) : null}

      {data.escrow ? (
        <>
          <Text style={styles.sectionTitle}>
            {t("transactionDetail.escrowSection", { defaultValue: "Escrow" })}
          </Text>
          <View style={styles.card}>
            <DetailRow
              label={t("transactionDetail.escrowStatus", { defaultValue: "Status" })}
              value={String(data.escrow.status).toUpperCase()}
            />
            <DetailRow
              label={t("transactionDetail.releaseEligible", {
                defaultValue: "Release eligible",
              })}
              value={
                data.escrow.release_eligible_at
                  ? new Date(data.escrow.release_eligible_at).toLocaleString()
                  : undefined
              }
            />
            <DetailRow
              label={t("transactionDetail.releasedAt", { defaultValue: "Released at" })}
              value={
                data.escrow.released_at
                  ? new Date(data.escrow.released_at).toLocaleString()
                  : undefined
              }
            />
            <DetailRow
              label={t("transactionDetail.releaseReason", {
                defaultValue: "Release reason",
              })}
              value={data.escrow.release_reason || undefined}
            />
          </View>
        </>
      ) : null}

      {isTrainer && (data.trainer_earnings_breakdown || data.escrow) ? (
        <TrainerEarningsBreakdown
          data={
            data.trainer_earnings_breakdown ??
            (data.escrow
              ? {
                  sessionSubtotalCents: data.escrow.session_subtotal_minor,
                  surgeCents: data.escrow.surge_minor,
                  commissionRate: data.escrow.commission_rate,
                  commissionCents: data.escrow.platform_fee_minor,
                  trainerPlatformFeeCents: data.escrow.trainer_platform_fee_minor,
                  trainerNetCents: data.escrow.trainer_net_minor,
                  escrowStatus: data.escrow.status,
                  holdCount: data.escrow.hold_count,
                }
              : null)
          }
          holds={holdLegsWithMinutes(data.escrow_holds, data.extension_breakdown)}
          currency={data?.amounts?.currency ?? data?.payment_summary?.currency}
        />
      ) : null}

      {data.payout_settlement ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("transactionDetail.withdrawal", { defaultValue: "Withdrawal" })}</Text>
          <DetailRow
            label={t("transactionDetail.gross", { defaultValue: "Gross" })}
            value={fmt(data.payout_settlement.grossMinor / 100, {
              currency: data?.amounts?.currency ?? data?.payment_summary?.currency ?? "USD",
            })}
          />
          <DetailRow
            label={t("transactionDetail.status", { defaultValue: "Status" })}
            value={data.payout_settlement.status || undefined}
          />
          <DetailRow
            label={t("transactionDetail.withdrawalFee", { defaultValue: "Withdrawal fee" })}
            value={fmt(data.payout_settlement.feeMinor / 100, {
              currency: data?.amounts?.currency ?? data?.payment_summary?.currency ?? "USD",
            })}
          />
          <DetailRow
            label={t("transactionDetail.tax", { defaultValue: "Tax" })}
            value={fmt((data.payout_settlement.taxMinor || 0) / 100, {
              currency: data?.amounts?.currency ?? data?.payment_summary?.currency ?? "USD",
            })}
          />
          <DetailRow
            label={t("transactionDetail.youReceive", { defaultValue: "You receive" })}
            value={fmt(data.payout_settlement.netMinor / 100, {
              currency: data?.amounts?.currency ?? data?.payment_summary?.currency ?? "USD",
            })}
          />
          <DetailRow
            label={t("transactionDetail.transferId", { defaultValue: "Transfer ID" })}
            value={data.payout_settlement.stripe_transfer_id || undefined}
          />
          <DetailRow
            label={t("transactionDetail.failure", { defaultValue: "Failure" })}
            value={data.payout_settlement.failure_reason || undefined}
          />
        </View>
      ) : null}

      {!isTrainer && data.payment_summary ? (
        <TraineeChargeBreakdown
          data={{
            sessionSubtotalMinor: data.payment_summary.sessionSubtotalMinor,
            surgeMinor: data.payment_summary.surgeMinor,
            traineePlatformFeeMinor: data.payment_summary.traineePlatformFeeMinor,
            processingFeeMinor: data.payment_summary.processingFeeMinor,
            taxMinor: data.payment_summary.taxMinor,
            chargeTotalMinor: data.payment_summary.chargeTotalMinor,
          }}
          holds={holdLegsWithMinutes(data.escrow_holds, data.extension_breakdown)}
          currency={data?.amounts?.currency ?? data?.payment_summary?.currency}
        />
      ) : null}

      {events.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>{t("transactionDetail.timelineSection")}</Text>
          <View style={styles.timelineCard}>
            {events.map((event, idx) => {
              const status: TimelineStepStatus =
                event.status === "completed"
                  ? "completed"
                  : event.status === "failed"
                    ? "failed"
                    : event.status === "active" || event.status === "pending"
                      ? "active"
                      : "pending";
              const isLast = idx === events.length - 1;
              const dotStyle = [
                styles.timelineDot,
                status === "completed" && styles.timelineDotCompleted,
                status === "active" && styles.timelineDotActive,
                status === "failed" && styles.timelineDotFailed,
              ];
              return (
                <View key={event.id ?? `${event.type}-${idx}`} style={styles.timelineRow}>
                  <View style={styles.timelineDotCol}>
                    <View style={dotStyle} />
                    {!isLast ? (
                      <View
                        style={[
                          styles.timelineConnector,
                          status === "completed" && styles.timelineConnectorCompleted,
                        ]}
                      />
                    ) : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text style={styles.timelineLabel}>
                      {event.label ??
                        timelineLabel(event.type, t)}
                    </Text>
                    <Text style={styles.timelineMeta}>
                      {event.timestamp
                        ? new Date(event.timestamp).toLocaleString()
                        : status === "active"
                          ? t("transactionDetail.timelineInProgress")
                          : status === "pending"
                            ? t("transactionDetail.timelineNotYet")
                            : "—"}
                      {event.reference ? ` · ${t("transactionDetail.timelineRef", { ref: event.reference })}` : ""}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      <View style={styles.actions}>
        {data.support?.reportAllowed !== false ? (
          <Button label={t("transactionDetail.reportIssue")} onPress={reportIssue} variant="secondary" fullWidth />
        ) : null}
        <Button
          label={t("transactionDetail.shareReceipt", { defaultValue: "Share receipt" })}
          onPress={() => void shareReceipt()}
          variant="secondary"
          fullWidth
        />
        <Button label={t("transactionDetail.copyTransactionId")} onPress={copyId} variant="secondary" fullWidth />
      </View>
    </ScrollView>
  );
}

function useTransactionDetailStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.lg },
      errorText: { ...typography.bodyMd, color: palette.textMuted },
      content: { padding: space.md, paddingBottom: space.xl, gap: space.sm },
      summaryCard: {
        backgroundColor: palette.brandNavy,
        borderRadius: radii.lg,
        padding: space.lg,
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
      },
      amountLabel: { color: palette.surfaceOnMedia, ...typography.bodyMd },
      amountValue: { ...typography.displayMd, color: palette.brandTextOn },
      amountSub: { color: palette.surfaceOnMedia, ...typography.bodySm, marginTop: -4, opacity: 0.92 },
      sectionTitle: { ...typography.subtitle, fontWeight: "700", color: palette.text, marginTop: space.sm },
      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      row: { gap: 2 },
      rowLabel: { ...typography.caption, color: palette.textMuted },
      rowValue: { ...typography.bodyMd, color: palette.text, fontWeight: "500" },
      copyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
      actions: { marginTop: space.lg, gap: space.sm },
      timelineCard: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      timelineRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
      timelineDotCol: { width: 24, alignItems: "center" },
      timelineDot: {
        width: 14,
        height: 14,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      },
      timelineDotCompleted: { backgroundColor: palette.success, borderColor: palette.success },
      timelineDotActive: { borderColor: palette.brandNavy, backgroundColor: palette.brandNavy },
      timelineDotFailed: { backgroundColor: palette.danger, borderColor: palette.danger },
      timelineConnector: {
        flex: 1,
        width: 2,
        backgroundColor: palette.border,
        marginVertical: 2,
      },
      timelineConnectorCompleted: { backgroundColor: palette.success },
      timelineBody: { flex: 1, paddingBottom: space.md },
      timelineLabel: { ...typography.bodyMd, fontWeight: "600", color: palette.text },
      timelineMeta: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
    })
  );
}


