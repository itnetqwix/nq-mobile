import type { TrainerEarningsHoldLeg } from "../../payments/TrainerEarningsBreakdown";
import type { TraineeChargeData } from "../../payments/TraineeChargeBreakdown";

export type PaymentReceiptInput = {
  role: "trainer" | "trainee";
  currency?: string;
  transactionId?: string | null;
  paymentMethod?: string | null;
  status?: string | null;
  session?: {
    booked_date?: string;
    session_start_time?: string;
    session_end_time?: string;
    status?: string;
  } | null;
  parties?: {
    trainer_name?: string;
    trainee_name?: string;
  } | null;
  traineeBreakdown?: TraineeChargeData | null;
  trainerNetMinor?: number;
  trainerBreakdown?: {
    sessionSubtotalCents?: number;
    surgeCents?: number;
    commissionCents?: number;
    trainerPlatformFeeCents?: number;
    trainerNetCents?: number;
  } | null;
  holds?: TrainerEarningsHoldLeg[] | null;
  lines?: Array<{ label: string; value: string }>;
};

function minorToStr(minor: unknown, currency: string, fmt: (n: number, o?: { currency?: string }) => string): string {
  const n = Number(minor);
  if (!Number.isFinite(n)) return "—";
  return fmt(n / 100, { currency });
}

function centsToStr(cents: unknown, currency: string, fmt: (n: number, o?: { currency?: string }) => string): string {
  const n = Number(cents);
  if (!Number.isFinite(n)) return "—";
  return fmt(n / 100, { currency });
}

export function buildPaymentReceiptText(
  input: PaymentReceiptInput,
  fmt: (n: number, opts?: { currency?: string }) => string
): string {
  const currency = input.currency ?? "USD";
  const lines: string[] = ["NetQwix payment receipt", ""];

  if (input.transactionId) lines.push(`Transaction: ${input.transactionId}`);
  if (input.status) lines.push(`Status: ${input.status}`);
  if (input.paymentMethod) lines.push(`Method: ${input.paymentMethod}`);
  lines.push("");

  const session = input.session;
  if (session) {
    lines.push("Session");
    if (session.booked_date) {
      lines.push(`  Date: ${new Date(session.booked_date).toLocaleDateString()}`);
    }
    if (session.session_start_time && session.session_end_time) {
      lines.push(`  Time: ${session.session_start_time} – ${session.session_end_time}`);
    }
    if (session.status) lines.push(`  Status: ${session.status}`);
    lines.push("");
  }

  if (input.parties?.trainer_name || input.parties?.trainee_name) {
    lines.push("Parties");
    if (input.parties.trainer_name) lines.push(`  Expert: ${input.parties.trainer_name}`);
    if (input.parties.trainee_name) lines.push(`  Enthusiast: ${input.parties.trainee_name}`);
    lines.push("");
  }

  if (input.role === "trainee" && input.traineeBreakdown) {
    const b = input.traineeBreakdown;
    lines.push("Charge breakdown");
    if (b.sessionSubtotalMinor != null) {
      lines.push(`  Session price: ${minorToStr(b.sessionSubtotalMinor, currency, fmt)}`);
    }
    if (Number(b.surgeMinor) > 0) {
      lines.push(`  Peak pricing: ${minorToStr(b.surgeMinor, currency, fmt)}`);
    }
    if (Number(b.traineePlatformFeeMinor) > 0) {
      lines.push(`  Platform fee: ${minorToStr(b.traineePlatformFeeMinor, currency, fmt)}`);
    }
    if (Number(b.processingFeeMinor) > 0) {
      lines.push(`  Processing fee: ${minorToStr(b.processingFeeMinor, currency, fmt)}`);
    }
    if (Number(b.taxMinor) > 0) {
      lines.push(`  Tax: ${minorToStr(b.taxMinor, currency, fmt)}`);
    }
    if (b.chargeTotalMinor != null) {
      lines.push(`  Total paid: ${minorToStr(b.chargeTotalMinor, currency, fmt)}`);
    }
    lines.push("");
  }

  if (input.role === "trainer") {
    lines.push("Your earnings");
    const tb = input.trainerBreakdown;
    if (tb?.sessionSubtotalCents != null) {
      lines.push(`  Session gross: ${centsToStr(tb.sessionSubtotalCents, currency, fmt)}`);
    }
    if (Number(tb?.surgeCents) > 0) {
      lines.push(`  Peak pricing: ${centsToStr(tb.surgeCents, currency, fmt)}`);
    }
    if (Number(tb?.commissionCents) > 0) {
      lines.push(`  Commission: -${centsToStr(tb.commissionCents, currency, fmt)}`);
    }
    if (Number(tb?.trainerPlatformFeeCents) > 0) {
      lines.push(`  Platform fee: -${centsToStr(tb.trainerPlatformFeeCents, currency, fmt)}`);
    }
    const netMinor =
      tb?.trainerNetCents ??
      (input.trainerNetMinor != null ? input.trainerNetMinor : null);
    if (netMinor != null) {
      lines.push(`  You earn: ${minorToStr(netMinor, currency, fmt)}`);
    }
    lines.push("");
  }

  if (input.holds && input.holds.length > 1) {
    lines.push("Payment legs");
    input.holds.forEach((leg, idx) => {
      const label =
        leg.kind === "extension"
          ? `Extension ${idx + 1}`
          : leg.kind === "booking"
            ? "Lesson"
            : `Payment ${idx + 1}`;
      const amount =
        input.role === "trainer"
          ? leg.trainerNetMinor
          : leg.chargeTotalMinor;
      lines.push(`  ${label}: ${minorToStr(amount, currency, fmt)} (${leg.status ?? "—"})`);
    });
    lines.push("");
  }

  if (input.lines?.length) {
    lines.push("Details");
    for (const row of input.lines) {
      lines.push(`  ${row.label}: ${row.value}`);
    }
    lines.push("");
  }

  lines.push("Questions? Contact support from the app.");
  return lines.join("\n");
}
