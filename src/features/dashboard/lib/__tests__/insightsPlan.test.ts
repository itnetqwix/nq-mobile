import {
  anyLockedUnlockable,
  clampRange,
  csvHasRows,
  formatPlanDate,
  insightsErrorKind,
  isPlanLookupFailed,
  isWrongAccountType,
  lockedLines,
  parseErrorBody,
  planChangeNotice,
  planRequiredInfo,
  planTargetForFeature,
  planTargetForRange,
  shownRange,
  upgradeAvailable,
  upgradeCta,
} from "../insightsPlan";

const plans: any[] = [
  { id: "free", label: "Starter", analytics: { historyDays: 30, features: { csv: false, earningsSeries: false } } },
  { id: "plus", label: "Silver", analytics: { historyDays: 90, features: { csv: false, earningsSeries: true } } },
  { id: "pro", label: "Gold", analytics: { historyDays: 180, features: { csv: true, earningsSeries: true } } },
];

describe("planChangeNotice", () => {
  const ctx = { planLabel: "Gold", canBuy: true, canHandOff: false, locale: "en-US" };
  it("ends", () => {
    const n = planChangeNotice({ kind: "ends", on: "2027-01-15T12:00:00.000Z", toPlanId: "free", toLabel: "Starter" }, ctx)!;
    expect(n.message).toBe("Your Gold plan ends on January 15, 2027. After that you'll have Starter insights (shorter history).");
    expect(n.action).toBeNull();
  });
  it("downgrade", () => {
    const n = planChangeNotice({ kind: "downgrade", on: "2027-01-15T12:00:00.000Z", toLabel: "Silver" }, ctx)!;
    expect(n.message).toBe("Your plan moves to Silver on January 15, 2027. Some insights will lock then.");
  });
  it("ended: action depends on store policy", () => {
    const c = { kind: "ended" as const, on: "2027-01-02T12:00:00.000Z", fromLabel: "Gold" };
    expect(planChangeNotice(c, ctx)!.message).toBe(
      "Your Gold plan ended on January 2, 2027. Renew to get your full history and insights back."
    );
    expect(planChangeNotice(c, ctx)!.action).toBe("plans");
    expect(planChangeNotice(c, { ...ctx, canBuy: false, canHandOff: true })!.action).toBe("web");
  });
  it("ended on iOS: states the fact, no action and no call to renew", () => {
    const n = planChangeNotice(
      { kind: "ended", on: "2027-01-02T12:00:00.000Z", fromLabel: "Gold" },
      { ...ctx, canBuy: false, canHandOff: false }
    )!;
    expect(n.action).toBeNull();
    expect(n.message).toBe("Your Gold plan ended on January 2, 2027. Your insights now match your current plan.");
    expect(`${n.title} ${n.message}`).not.toMatch(/renew|website|buy|upgrade|\$/i);
  });
  it("omits the notice for an invalid or missing date, or no change", () => {
    expect(planChangeNotice({ kind: "ends", on: "nope", toLabel: "Free" }, ctx)).toBeNull();
    expect(planChangeNotice({ kind: "ends", on: "", toLabel: "Free" }, ctx)).toBeNull();
    expect(planChangeNotice(null, ctx)).toBeNull();
    expect(planChangeNotice(undefined, ctx)).toBeNull();
    expect(formatPlanDate(undefined)).toBeNull();
    expect(formatPlanDate(NaN)).toBeNull();
  });
  it("uses server labels, not fixed names", () => {
    const n = planChangeNotice({ kind: "ends", on: "2027-01-15T12:00:00.000Z", toLabel: "Basic Tier" }, { ...ctx, planLabel: "VIP" })!;
    expect(n.message).toContain("VIP");
    expect(n.message).toContain("Basic Tier");
    expect(n.message).not.toMatch(/Plus|Pro\b|Max/);
  });
  it("is locale aware", () => {
    const n = planChangeNotice({ kind: "ended", on: "2027-01-02T12:00:00.000Z", fromLabel: "X" }, { ...ctx, locale: "de-DE" })!;
    expect(n.message).toContain("2. Januar 2027");
  });
});

describe("error classification", () => {
  const axiosErr = (status: number, data: unknown) => ({ response: { status, data } });
  it("detects PLAN_LOOKUP_FAILED in axios errors, bodies and download files", () => {
    const body = { status: "fail", code: "PLAN_LOOKUP_FAILED", error: "x" };
    expect(isPlanLookupFailed(axiosErr(503, body))).toBe(true);
    expect(isPlanLookupFailed(body)).toBe(true);
    expect(isPlanLookupFailed(JSON.stringify(body))).toBe(true);
    expect(isPlanLookupFailed({ status: 503, body: JSON.stringify(body) })).toBe(true);
    expect(isPlanLookupFailed(axiosErr(503, "<html>Bad gateway</html>"))).toBe(false);
    expect(isPlanLookupFailed(axiosErr(503, {}))).toBe(false);
    expect(isPlanLookupFailed(null)).toBe(false);
    expect(isPlanLookupFailed(undefined)).toBe(false);
    expect(isPlanLookupFailed("not json")).toBe(false);
    expect(isPlanLookupFailed(new Error("boom"))).toBe(false);
  });
  it("reads PLAN_REQUIRED, including a null plan", () => {
    expect(planRequiredInfo(axiosErr(403, { code: "PLAN_REQUIRED", requiredPlan: "Gold" }))).toEqual({ requiredPlan: "Gold" });
    expect(planRequiredInfo(axiosErr(403, { code: "PLAN_REQUIRED", requiredPlan: null }))).toEqual({ requiredPlan: null });
    expect(planRequiredInfo(JSON.stringify({ code: "PLAN_REQUIRED", requiredPlan: " " }))).toEqual({ requiredPlan: null });
    expect(planRequiredInfo(axiosErr(403, { error: "x" }))).toBeNull();
  });
  it("classifies insights errors", () => {
    expect(insightsErrorKind(axiosErr(503, { code: "PLAN_LOOKUP_FAILED" }))).toBe("plan_lookup");
    expect(insightsErrorKind(axiosErr(403, { code: "PLAN_REQUIRED", requiredPlan: null }))).toBe("plan_required");
    expect(insightsErrorKind(axiosErr(403, { status: "fail", error: "This action isn't available for your account type." }))).toBe("wrong_account");
    expect(insightsErrorKind(axiosErr(500, { error: "x" }))).toBe("other");
    expect(insightsErrorKind(new Error("Network Error"))).toBe("other");
  });
  it("parseErrorBody ignores junk", () => {
    expect(parseErrorBody("[1]")).toBeNull();
    expect(parseErrorBody("{bad")).toBeNull();
    expect(parseErrorBody([1])).toBeNull();
    expect(parseErrorBody(5)).toBeNull();
  });
  it("only trainers see Insights; an unknown account type is not wrong", () => {
    expect(isWrongAccountType("Trainee")).toBe(true);
    expect(isWrongAccountType("Trainer")).toBe(false);
    expect(isWrongAccountType(null)).toBe(false);
    expect(isWrongAccountType(undefined)).toBe(false);
  });
  it("detects an empty CSV", () => {
    expect(csvHasRows("")).toBe(false);
    expect(csvHasRows(null)).toBe(false);
    expect(csvHasRows("date,amount\n")).toBe(false);
    expect(csvHasRows("date,amount\r\n\r\n")).toBe(false);
    expect(csvHasRows("date,amount\n2027-01-01,10\n")).toBe(true);
  });
});

describe("upgrade call to action", () => {
  it("only an explicit null removes it", () => {
    expect(upgradeAvailable(undefined, true)).toBe(true);
    expect(upgradeAvailable(undefined, false)).toBe(false);
    expect(upgradeAvailable(null, true)).toBe(false);
    expect(upgradeAvailable({ label: "Gold", planId: "pro" }, false)).toBe(true);
  });
  it("picks the in-app button, the web page (Android) or nothing (iOS)", () => {
    expect(upgradeCta({ canBuy: true, canHandOff: false }, true)).toBe("button");
    expect(upgradeCta({ canBuy: true, canHandOff: true }, true)).toBe("button");
    expect(upgradeCta({ canBuy: false, canHandOff: true }, true)).toBe("web");
    expect(upgradeCta({ canBuy: false, canHandOff: false }, true)).toBe("none");
    expect(upgradeCta({ canBuy: true, canHandOff: true }, false)).toBe("none");
  });
  it("locked lines carry the server plan, null, or unknown", () => {
    const lines = lockedLines({
      trend: false,
      funnel: false,
      breakdown: true,
      lockedFeatures: [
        { key: "trend", requiredPlan: "Silver" },
        { key: "funnel", requiredPlan: null },
      ] as any,
    });
    expect(lines).toEqual([
      { key: "trend", requiredPlan: "Silver" },
      { key: "funnel", requiredPlan: null },
    ]);
    expect(anyLockedUnlockable(lines)).toBe(true);
    expect(anyLockedUnlockable([{ key: "trend", requiredPlan: null }])).toBe(false);
    expect(lockedLines({ trend: false })).toEqual([
      { key: "trend", requiredPlan: undefined },
      { key: "funnel", requiredPlan: undefined },
      { key: "breakdown", requiredPlan: undefined },
    ]);
    expect(anyLockedUnlockable(lockedLines({ trend: false }))).toBe(true);
    expect(lockedLines({ trend: true, funnel: true, breakdown: true })).toEqual([]);
  });
  it("finds the plan for a range or feature from the catalog", () => {
    expect(planTargetForRange(90, plans)).toEqual({ state: "plan", label: "Silver" });
    expect(planTargetForRange(365, plans)).toEqual({ state: "none" });
    expect(planTargetForRange(90, undefined)).toEqual({ state: "unknown" });
    expect(planTargetForRange(90, [{ id: "free", label: "Free" } as any])).toEqual({ state: "unknown" });
    expect(planTargetForFeature("csv", plans)).toEqual({ state: "plan", label: "Gold" });
    expect(planTargetForFeature("outlook", plans)).toEqual({ state: "none" });
    expect(planTargetForFeature("csv", [])).toEqual({ state: "unknown" });
  });
});

describe("clampRange", () => {
  const free = [7, 30];
  it("keeps a valid range", () => {
    expect(clampRange(30, free)).toBe(30);
    expect(clampRange(7, free)).toBe(7);
  });
  it("brings an over-long range down to what the plan allows", () => {
    expect(clampRange(365, free)).toBe(30);
    expect(clampRange(90, free)).toBe(30);
    expect(clampRange(60, [7, 30, 90])).toBe(30);
  });
  it("handles bad input", () => {
    expect(clampRange(NaN, free)).toBe(30);
    expect(clampRange(-5, free)).toBe(30);
    expect(clampRange(0, free)).toBe(30);
    expect(clampRange(undefined, free)).toBe(30);
    expect(clampRange("90", free)).toBe(30);
    expect(clampRange(Infinity, free)).toBe(30);
    expect(clampRange(NaN, [7])).toBe(7);
    expect(clampRange(3, free)).toBe(7);
  });
  it("copes with unsorted, junk or empty allowed lists", () => {
    expect(clampRange(90, [90, 7, 30])).toBe(90);
    expect(clampRange(90, [NaN, -1, 0, 7])).toBe(7);
    expect(clampRange(90, [])).toBe(90);
    expect(clampRange(90, undefined)).toBe(90);
  });
  it("highlights the range of the data on screen", () => {
    expect(shownRange({ days: 90, plan: { ranges: [7, 30, 90] } }, 365)).toBe(90);
    expect(shownRange({ days: 60, plan: { ranges: [7, 30] } }, 60)).toBe(30);
    expect(shownRange(undefined, 30)).toBe(30);
  });
});
