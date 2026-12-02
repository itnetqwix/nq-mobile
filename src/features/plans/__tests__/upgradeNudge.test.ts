import {
  decideUpgradeNudge,
  GLOBAL_CAP_MS,
  mergeNudgeState,
  nextTier,
  TRIGGER_SILENCE_MS,
  type NudgeState,
  type UpgradeNudgeInput,
} from "../upgradeNudge";

jest.mock("../PlanSheetContext", () => ({}));

const NOW = 1_800_000_000_000;
const empty: NudgeState = { lastShownAt: null, dismissedAt: {} };
const base: UpgradeNudgeInput = {
  trigger: "recording",
  now: NOW,
  state: empty,
  platformCanSell: true,
  inLiveLesson: false,
  accountAgeDays: 30,
  planId: "free",
  recordingEnabled: false,
  pct: 10,
};
const run = (o: Partial<UpgradeNudgeInput>) => decideUpgradeNudge({ ...base, ...o });

describe("decideUpgradeNudge", () => {
  it("offers Plus recording to a free user", () => {
    expect(run({})).toMatchObject({ reason: "recording", suggestedPlanId: "plus_5gb", urgent: false });
  });

  it("is silent on iOS and during a live lesson, even for urgent states", () => {
    expect(run({ platformCanSell: false })).toBeNull();
    expect(run({ inLiveLesson: true })).toBeNull();
    expect(run({ trigger: "pastDue", billingStatus: "past_due", inLiveLesson: true })).toBeNull();
  });

  it("does not sell recording to a plan that already has it", () => {
    expect(run({ planId: "plus_5gb", recordingEnabled: true })).toBeNull();
  });

  it("never pitches recording when the server did not say recording is off", () => {
    expect(run({ recordingEnabled: undefined })).toBeNull();
  });

  it("holds off new accounts", () => {
    expect(run({ accountAgeDays: 1 })).toBeNull();
  });

  it("enforces the 7-day global cap across triggers", () => {
    const state = { lastShownAt: NOW - GLOBAL_CAP_MS + 1000, dismissedAt: {} };
    expect(run({ state })).toBeNull();
    expect(run({ state: { ...state, lastShownAt: NOW - GLOBAL_CAP_MS - 1 } })).not.toBeNull();
  });

  it("silences a dismissed trigger for 30 days but not other triggers", () => {
    const state = { lastShownAt: null, dismissedAt: { recording: NOW - TRIGGER_SILENCE_MS + 1000 } };
    expect(run({ state })).toBeNull();
    expect(run({ state, trigger: "tierNext", pct: 75 })).not.toBeNull();
    expect(
      run({ state: { lastShownAt: null, dismissedAt: { recording: NOW - TRIGGER_SILENCE_MS - 1 } } })
    ).not.toBeNull();
  });

  it("urgent states bypass caps, silence and account age", () => {
    const state = { lastShownAt: NOW, dismissedAt: { pastDue: NOW } };
    expect(
      run({ trigger: "pastDue", billingStatus: "past_due", state, accountAgeDays: 0 })
    ).toMatchObject({ urgent: true, dismissible: false, reason: "pastDue" });
    expect(run({ trigger: "uploadBlocked", state, accountAgeDays: 0 })?.urgent).toBe(true);
  });

  it("pastDue needs an actual past_due status", () => {
    expect(run({ trigger: "pastDue", billingStatus: "active" })).toBeNull();
  });

  it("suggests the next tier by usage threshold and never upsells Max", () => {
    expect(run({ trigger: "tierNext", pct: 69 })).toBeNull();
    expect(run({ trigger: "tierNext", pct: 72 })).toMatchObject({ suggestedPlanId: "plus_5gb", reason: "nextTier" });
    expect(run({ trigger: "tierNext", planId: "plus_5gb", pct: 79 })).toBeNull();
    expect(run({ trigger: "tierNext", planId: "plus_5gb", pct: 82 })?.suggestedPlanId).toBe("pro_10gb");
    expect(run({ trigger: "tierNext", planId: "pro_10gb", pct: 95 })).toMatchObject({
      suggestedPlanId: "max_25gb",
      reason: "storageFull",
    });
    expect(run({ trigger: "tierNext", planId: "max_25gb", pct: 99 })).toBeNull();
  });

  it("flags a prepaid plan the server says will end (no cancel flag needed)", () => {
    expect(run({ trigger: "endingSoon", planId: "plus_5gb", cancelAtPeriodEnd: false, willEnd: true })).toMatchObject({
      reason: "endingSoon",
    });
    expect(run({ trigger: "endingSoon", planId: "free", willEnd: true })).toBeNull();
  });

  it("only flags ending plans that are paid and set to cancel", () => {
    expect(run({ trigger: "endingSoon", planId: "pro_10gb", cancelAtPeriodEnd: true })).toMatchObject({
      reason: "endingSoon",
    });
    expect(run({ trigger: "endingSoon", planId: "pro_10gb", cancelAtPeriodEnd: false })).toBeNull();
    expect(run({ trigger: "endingSoon", planId: "free", cancelAtPeriodEnd: true })).toBeNull();
  });

  it("win-back waits a week after the lapse", () => {
    expect(run({ trigger: "winBack", daysSinceLapse: 3 })).toBeNull();
    expect(run({ trigger: "winBack", daysSinceLapse: null })).toBeNull();
    expect(run({ trigger: "winBack", daysSinceLapse: 8 })?.reason).toBe("winBack");
  });
});

describe("helpers", () => {
  it("nextTier walks the ladder", () => {
    expect(nextTier("free")).toBe("plus_5gb");
    expect(nextTier("pro_10gb")).toBe("max_25gb");
    expect(nextTier("max_25gb")).toBeNull();
    expect(nextTier("weird")).toBeNull();
  });

  it("mergeNudgeState keeps the stricter of local and server", () => {
    const m = mergeNudgeState(
      { lastShownAt: 100, dismissedAt: { a: 5, b: 9 } },
      { lastShownAt: 200, dismissedAt: { a: 7 } }
    );
    expect(m).toEqual({ lastShownAt: 200, dismissedAt: { a: 7, b: 9 } });
    expect(mergeNudgeState(empty, null)).toEqual(empty);
    expect(mergeNudgeState({ lastShownAt: null, dismissedAt: {} }, { lastShownAt: 50, dismissedAt: {} }).lastShownAt).toBe(50);
  });
});
