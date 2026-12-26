import type { TFunction } from "i18next";

export type CancellationTier = { minHoursBefore: number; refundPercent: number };

export type RefundDestination = "wallet" | "card" | "mixed" | null;

/** Subset of the cancel quote the copy helpers need. */
export type CancelQuoteCopyInput = {
  allowed: boolean;
  basis: "pending" | "trainer_cancel" | "policy_tier";
  refund_percent: number;
  paid_amount: number;
  refund_amount: number;
  next_change_at?: string | null;
  next_refund_percent?: number | null;
  grace_ends_at?: string | null;
  refund_destination?: RefundDestination;
};

/** Free-cancel window after booking (server `CANCELLATION_GRACE`). */
export type CancellationGrace = { minutes: number; minHoursBeforeStart: number };

export function describeCancellationGrace(
  t: TFunction,
  grace: CancellationGrace | null | undefined
): string | null {
  if (!grace?.minutes) return null;
  return t("sessions.cancelPolicyGrace", {
    minutes: grace.minutes,
    hours: grace.minHoursBeforeStart,
    defaultValue:
      "Changed your mind? Cancel within {{minutes}} min of booking for a full refund (when the session is {{hours}}h+ away).",
  });
}

export type CoachPenaltyPreview =
  | { enabled: false }
  | {
      enabled: true;
      counts: boolean;
      monthly_cancels: number;
      free_limit: number;
      fine_minor: number | null;
      currency: string;
    };

/** Monthly cancel-after-accept count and any fine, for the coach cancel confirm; null when it doesn't apply. */
export function describeCoachPenalty(
  t: TFunction,
  penalty: CoachPenaltyPreview | null | undefined
): string | null {
  if (!penalty?.enabled || !penalty.counts) return null;
  const count = t("sessions.coachPenaltyCount", {
    nth: penalty.monthly_cancels + 1,
    free: penalty.free_limit,
    defaultValue: "This is cancellation {{nth}} after accepting this month ({{free}} free).",
  });
  if (penalty.fine_minor == null || penalty.fine_minor <= 0) return count;
  return `${count} ${t("sessions.coachPenaltyFine", {
    amount: (penalty.fine_minor / 100).toFixed(2),
    defaultValue:
      "A ${{amount}} cancellation fine will be taken from your wallet, or from your next earnings if your balance is short.",
  })}`;
}

/** One bullet line per tier, furthest-from-start first. */
export function describeCancellationTiers(
  t: TFunction,
  tiers: CancellationTier[] | null | undefined
): string[] {
  const sorted = [...(tiers ?? [])].sort((a, b) => b.minHoursBefore - a.minHoursBefore);
  return sorted.map((tier, i) =>
    i === 0
      ? t("sessions.cancelPolicyTierFirst", {
          hours: tier.minHoursBefore,
          percent: tier.refundPercent,
          defaultValue: "• {{hours}}h+ before: {{percent}}% refund",
        })
      : t("sessions.cancelPolicyTierUnder", {
          hours: sorted[i - 1].minHoursBefore,
          percent: tier.refundPercent,
          defaultValue: "• Under {{hours}}h: {{percent}}% refund",
        })
  );
}

export function refundDestinationLabel(
  t: TFunction,
  destination: RefundDestination | undefined,
  whose: "your" | "their" = "your"
): string {
  if (whose === "their") {
    switch (destination) {
      case "card":
        return t("sessions.refundToTheir.card", { defaultValue: "their original card" });
      case "wallet":
        return t("sessions.refundToTheir.wallet", { defaultValue: "their NetQwix wallet" });
      case "mixed":
        return t("sessions.refundToTheir.mixed", {
          defaultValue: "their wallet and card, split the way they paid",
        });
      default:
        return t("sessions.refundToTheir.unknown", {
          defaultValue: "their original payment method or wallet",
        });
    }
  }
  switch (destination) {
    case "card":
      return t("sessions.refundTo.card", { defaultValue: "your original card" });
    case "wallet":
      return t("sessions.refundTo.wallet", { defaultValue: "your NetQwix wallet" });
    case "mixed":
      return t("sessions.refundTo.mixed", {
        defaultValue: "your wallet and card, split the way you paid",
      });
    default:
      return t("sessions.refundTo.unknown", {
        defaultValue: "your original payment method or wallet",
      });
  }
}

/** What the canceller gets back, e.g. "$40.00 back (50% of $80.00) to your original card." */
export function describeCancelOutcome(t: TFunction, quote: CancelQuoteCopyInput): string {
  if (!(quote.paid_amount > 0)) {
    return t("sessions.cancelOutcomeUnpaid", {
      defaultValue: "This session wasn't paid for, so there's nothing to refund.",
    });
  }
  if (quote.refund_percent <= 0) {
    return t("sessions.cancelConfirmedNoRefund", {
      defaultValue: "No refund applies this close to the start time.",
    });
  }
  const to = refundDestinationLabel(t, quote.refund_destination);
  const amount = quote.refund_amount.toFixed(2);
  if (quote.refund_percent >= 100) {
    return t("sessions.cancelOutcomeFull", {
      amount,
      to,
      defaultValue: "Full refund: ${{amount}} back to {{to}}.",
    });
  }
  return t("sessions.cancelOutcomePartial", {
    amount,
    percent: quote.refund_percent,
    paid: quote.paid_amount.toFixed(2),
    to,
    defaultValue: "${{amount}} back ({{percent}}% of ${{paid}}) to {{to}}.",
  });
}

const defaultFormatWhen = (d: Date) =>
  d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** How long the current refund lasts; null when there's nothing useful to say. */
export function describeRefundWindow(
  t: TFunction,
  quote: CancelQuoteCopyInput,
  formatWhen: (d: Date) => string = defaultFormatWhen
): string | null {
  if (!quote.allowed) return null;
  if (quote.basis === "pending") {
    return t("sessions.refundWindowPending", {
      defaultValue: "Free to cancel until your Expert confirms.",
    });
  }
  if (quote.basis !== "policy_tier") return null;
  const pct = quote.refund_percent;
  if (quote.grace_ends_at && quote.next_refund_percent != null) {
    const when = formatWhen(new Date(quote.grace_ends_at));
    return quote.next_refund_percent > 0
      ? t("sessions.refundWindowGrace", {
          when,
          next: quote.next_refund_percent,
          defaultValue: "Just booked: free to cancel until {{when}}, then {{next}}%.",
        })
      : t("sessions.refundWindowGraceNone", {
          when,
          defaultValue: "Just booked: free to cancel until {{when}}, then no refund.",
        });
  }
  if (quote.next_change_at && quote.next_refund_percent != null) {
    const when = formatWhen(new Date(quote.next_change_at));
    const key =
      quote.next_refund_percent > 0 ? "sessions.refundWindowUntil" : "sessions.refundWindowUntilNone";
    return t(key, {
      percent: pct,
      next: quote.next_refund_percent,
      when,
      defaultValue:
        quote.next_refund_percent > 0
          ? "{{percent}}% refund if you cancel before {{when}}, then {{next}}%."
          : "{{percent}}% refund if you cancel before {{when}}, then no refund.",
    });
  }
  return pct > 0
    ? t("sessions.refundWindowNow", { percent: pct, defaultValue: "Cancelling now refunds {{percent}}%." })
    : t("sessions.refundWindowNone", { defaultValue: "Cancelling now won't be refunded." });
}
