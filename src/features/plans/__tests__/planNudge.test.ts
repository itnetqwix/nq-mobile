import {
  isNudgeSnoozed,
  NUDGE_COOLDOWN_MS,
  planNudgeVariant,
  surfaceAllows,
} from "../planNudge";

describe("planNudgeVariant", () => {
  it("shows nothing on a healthy account", () => {
    expect(planNudgeVariant({ pct: 40, planId: "free" })).toBeNull();
  });
  it("escalates with usage", () => {
    expect(planNudgeVariant({ pct: 75, planId: "free" })).toBe("soft");
    expect(planNudgeVariant({ pct: 92, planId: "plus_5gb" })).toBe("strong");
  });
  it("prioritises past_due, then blocked", () => {
    expect(planNudgeVariant({ pct: 10, billingStatus: "past_due", blocked: true })).toBe("pastDue");
    expect(planNudgeVariant({ pct: 10, blocked: true })).toBe("blocked");
  });
  it("never upsells the top tier on usage alone", () => {
    expect(planNudgeVariant({ pct: 99, planId: "max_25gb" })).toBeNull();
  });
});

describe("isNudgeSnoozed", () => {
  const now = 1_000_000_000_000;
  it("snoozes soft/strong within the cooldown only", () => {
    expect(isNudgeSnoozed("soft", now - 1000, now)).toBe(true);
    expect(isNudgeSnoozed("strong", now - NUDGE_COOLDOWN_MS - 1, now)).toBe(false);
    expect(isNudgeSnoozed("soft", null, now)).toBe(false);
  });
  it("never snoozes pastDue or blocked", () => {
    expect(isNudgeSnoozed("pastDue", now - 1000, now)).toBe(false);
    expect(isNudgeSnoozed("blocked", now - 1000, now)).toBe(false);
  });
});

describe("surfaceAllows", () => {
  it("keeps the home dashboard to serious states", () => {
    expect(surfaceAllows("home", "soft")).toBe(false);
    expect(surfaceAllows("home", "strong")).toBe(true);
    expect(surfaceAllows("locker", "soft")).toBe(true);
  });
});
