import type { TFunction } from "i18next";
import {
  describeCancelOutcome,
  describeCoachPenalty,
  describeRefundWindow,
  type CancelQuoteCopyInput,
} from "../cancellationPolicy";

/** Minimal t: renders defaultValue with {{vars}} so assertions read like the English copy. */
const t = ((_key: string, opts: Record<string, unknown> = {}) =>
  String(opts.defaultValue ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? ""))) as unknown as TFunction;

const quote = (over: Partial<CancelQuoteCopyInput>): CancelQuoteCopyInput => ({
  allowed: true,
  basis: "policy_tier",
  refund_percent: 50,
  paid_amount: 80,
  refund_amount: 40,
  next_change_at: null,
  next_refund_percent: null,
  refund_destination: "card",
  ...over,
});

describe("describeCancelOutcome", () => {
  it("shows amount, percent and destination", () => {
    expect(describeCancelOutcome(t, quote({}))).toBe("$40.00 back (50% of $80.00) to your original card.");
    expect(
      describeCancelOutcome(t, quote({ refund_percent: 100, refund_amount: 80, refund_destination: "wallet" }))
    ).toBe("Full refund: $80.00 back to your NetQwix wallet.");
    expect(describeCancelOutcome(t, quote({ refund_percent: 0 }))).toMatch(/No refund/);
  });
});

describe("describeRefundWindow", () => {
  const fmt = () => "Fri 4:00 PM";
  it("names the deadline and the next tier", () => {
    expect(
      describeRefundWindow(
        t,
        quote({ refund_percent: 100, next_change_at: "2026-10-03T16:00:00Z", next_refund_percent: 50 }),
        fmt
      )
    ).toBe("100% refund if you cancel before Fri 4:00 PM — then 50%.");
    expect(
      describeRefundWindow(t, quote({ next_change_at: "2026-10-03T16:00:00Z", next_refund_percent: 0 }), fmt)
    ).toBe("50% refund if you cancel before Fri 4:00 PM — then no refund.");
  });

  it("names the free-cancel window right after booking", () => {
    expect(
      describeRefundWindow(
        t,
        quote({
          refund_percent: 100,
          grace_ends_at: "2026-10-03T16:00:00Z",
          next_change_at: "2026-10-03T16:00:00Z",
          next_refund_percent: 50,
        }),
        fmt
      )
    ).toBe("Just booked: free to cancel until Fri 4:00 PM — then 50%.");
  });

  it("covers pending, coach, last tier and blocked", () => {
    expect(describeRefundWindow(t, quote({ basis: "pending" }))).toMatch(/until your Expert confirms/);
    expect(describeRefundWindow(t, quote({ basis: "trainer_cancel" }))).toBeNull();
    expect(describeRefundWindow(t, quote({ refund_percent: 0 }))).toBe("Cancelling now won't be refunded.");
    expect(describeRefundWindow(t, quote({ allowed: false }))).toBeNull();
  });
});

describe("describeCoachPenalty", () => {
  const preview = { enabled: true as const, counts: true, monthly_cancels: 8, free_limit: 8, currency: "USD" };
  it("shows the count, and the fine once over the free limit", () => {
    expect(describeCoachPenalty(t, { ...preview, monthly_cancels: 3, fine_minor: null })).toBe(
      "This is cancellation 4 after accepting this month (8 free)."
    );
    expect(describeCoachPenalty(t, { ...preview, fine_minor: 750 })).toMatch(
      /^This is cancellation 9 .* A \$7\.50 cancellation fine/
    );
  });

  it("stays quiet when off or not counted", () => {
    expect(describeCoachPenalty(t, { enabled: false })).toBeNull();
    expect(describeCoachPenalty(t, { ...preview, counts: false, fine_minor: null })).toBeNull();
  });
});
