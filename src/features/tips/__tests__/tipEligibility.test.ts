import { canSendTip, shouldOfferTipPrompt, tipBlockedNote } from "../tipEligibility";

const NOW = Date.parse("2026-10-09T12:00:00Z");
const open = { eligible: true, code: null, reason: null, windowEndsAt: "2026-10-12T12:00:00Z" };
const rated = { trainee: { sessionRating: 5 } };
const noTips = { count: 0, totalMinor: 0, currency: null, lastTipAt: null, hasRefunded: false };

describe("tip eligibility (mobile)", () => {
  it("follows the server flag and never offers tips to the trainer", () => {
    expect(canSendTip({ status: "completed", tipEligibility: open }, false)).toBe(true);
    expect(canSendTip({ status: "completed", tipEligibility: open }, true)).toBe(false);
    const leftEarly = { eligible: false, code: "SESSION_NOT_COMPLETE", reason: "x", windowEndsAt: null };
    expect(canSendTip({ status: "completed", tipEligibility: leftEarly }, false)).toBe(false);
  });

  it("falls back to completed status for rows without tipEligibility", () => {
    expect(canSendTip({ status: "completed" }, false)).toBe(true);
    expect(canSendTip({ status: "confirmed" }, false)).toBe(false);
  });

  it("explains disputes and closed windows only", () => {
    const dispute = { eligible: false, code: "TIP_BLOCKED_DISPUTE", reason: "Disputed.", windowEndsAt: null };
    const disabled = { eligible: false, code: "TIPS_DISABLED", reason: "Off.", windowEndsAt: null };
    expect(tipBlockedNote({ tipEligibility: dispute }, false)).toBe("Disputed.");
    expect(tipBlockedNote({ tipEligibility: disabled }, false)).toBeNull();
    expect(tipBlockedNote({ tipEligibility: dispute }, true)).toBeNull();
  });

  it("prompts once a rated, untipped lesson is still inside its window", () => {
    const row = { status: "completed", ratings: rated, tipSummary: noTips, tipEligibility: open };
    expect(shouldOfferTipPrompt(row, false, NOW)).toBe(true);
    expect(shouldOfferTipPrompt({ ...row, ratings: undefined }, false, NOW)).toBe(false);
    expect(shouldOfferTipPrompt({ ...row, tipSummary: { ...noTips, count: 1 } }, false, NOW)).toBe(false);
    expect(shouldOfferTipPrompt(row, false, Date.parse("2026-10-13T00:00:00Z"))).toBe(false);
    expect(shouldOfferTipPrompt(row, true, NOW)).toBe(false);
  });
});
