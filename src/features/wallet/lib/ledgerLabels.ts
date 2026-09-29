import { lockerLedgerTitle } from "../../booking/recordingCheckout";

type LedgerMetadata = {
  kind?: string;
  session_id?: string;
  refund_reason?: string;
  reason?: string;
  plan_label?: string;
  plan_id?: string;
  interval?: string;
};

/** English labels — keep aligned with web `refundReasonLabels.ts` / sessions.outcome i18n. */
const REFUND_REASON_LABELS: Record<string, string> = {
  accept_expired: "Request expired",
  join_expired: "Join window missed",
  declined: "Declined",
  no_show: "No show",
  scheduled_trainer_no_show: "No show",
  trainer_cancelled: "Coach cancelled",
  trainer_cancelled_scheduled: "Coach cancelled",
  trainee_cancelled: "Session cancelled",
  trainee_cancelled_scheduled: "Enthusiast cancelled",
  scheduled_unconfirmed_expired: "Unconfirmed — expired at start time",
  scheduled_overlap_superseded: "Cancelled — overlapping session confirmed first",
};

export function ledgerReferenceLabel(
  referenceType?: string,
  metadata?: LedgerMetadata | null
): string {
  const t = String(referenceType ?? "").toLowerCase();
  const kind = String(metadata?.kind ?? "").toLowerCase();
  const reasonKey = String(metadata?.refund_reason ?? metadata?.reason ?? "")
    .trim()
    .toLowerCase();
  const refundLabel = REFUND_REASON_LABELS[reasonKey] ?? null;

  if (t === "topup") return "Top-up";
  if (t === "extension" || kind === "extension") return "Extension hold";
  if (t === "escrow_hold") {
    return kind === "extension" ? "Extension hold" : "Lesson hold";
  }
  if (t === "booking") return kind === "extension" ? "Extension payment" : "Lesson payment";
  if (t === "refund" || t === "escrow_refund") {
    return refundLabel ? `Refund · ${refundLabel}` : "Refund";
  }
  if (t === "payout") return "Payout";
  if (t === "escrow_release") return "Payment released";
  if (t === "storage_upgrade") {
    return lockerLedgerTitle(metadata as { plan_label?: unknown; plan_id?: unknown; interval?: unknown });
  }
  if (t === "adjustment") return "Balance adjustment";
  if (t === "package") return packageLedgerTitle((metadata as { action?: unknown })?.action);
  return referenceType ? String(referenceType).replace(/_/g, " ") : "Transaction";
}

function packageLedgerTitle(action: unknown): string {
  if (action === "purchase") return "Lesson package";
  if (action === "redeem") return "Package lesson applied";
  if (action === "refund_remaining") return "Package refund";
  return "Package adjustment";
}

export function formatLedgerAmount(entryType: string, amountMinor: number): string {
  const dollars = (Math.abs(amountMinor) / 100).toFixed(2);
  const sign = entryType === "credit" ? "+" : "−";
  return `${sign}$${dollars}`;
}
