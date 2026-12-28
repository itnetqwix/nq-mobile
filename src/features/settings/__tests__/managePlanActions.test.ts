import type { StorageAutopay, StorageContinuePrompt, StoragePlanInfo } from "../../home/api/homeApi";
import { managePlanActions, managePlanInfo, planWaitId, settingsWaitCopyKeys } from "../lib/managePlanActions";

const END = "2027-01-05T23:30:00.000Z";
const GRACE = "2027-01-02T10:00:00.000Z";
const GB = 1024 ** 3;

const card = (enabled: boolean): StorageAutopay => ({
  enabled,
  method: "card",
  nextChargeAt: enabled ? END : null,
  amountCents: enabled ? 399 : null,
  canToggle: true,
});
const wallet = (enabled: boolean): StorageAutopay => ({ ...card(enabled), method: "wallet" });
const NONE: StorageAutopay = { enabled: false, method: "none", nextChargeAt: null, amountCents: null, canToggle: false };

const prompt = (kind: StorageContinuePrompt["kind"]): StorageContinuePrompt => ({
  kind,
  endsAt: END,
  daysLeft: 1,
  autopay: false,
  autopayMethod: "none",
  periodKey: `${kind}:1`,
});

function plan(over: Partial<StoragePlanInfo> = {}): StoragePlanInfo {
  return {
    planId: "plus_5gb",
    planLabel: "Plus",
    quotaBytes: 5 * GB,
    usedBytes: GB,
    state: "ok",
    actions: { canUpgrade: true, canCancel: true, canResume: false, uploadsBlocked: false, canManageBilling: true },
    billingInterval: "monthly",
    periodEnd: END,
    renews: true,
    billingStatus: "active",
    currency: "GBP",
    autopay: card(true),
    plans: [
      { id: "plus_5gb", label: "Plus", quotaBytes: 5 * GB, monthlyPrice: 3.99, yearlyPrice: 43, yearlySavingsPercent: 10 },
      { id: "pro_10gb", label: "Pro", quotaBytes: 10 * GB, monthlyPrice: 7.99, yearlyPrice: 86, yearlySavingsPercent: 10 },
    ],
    ...over,
  };
}
const noSub = { canUpgrade: true, canCancel: false, canResume: false, uploadsBlocked: false, canManageBilling: false };

const STATES: Record<string, StoragePlanInfo> = {
  cardRenewing: plan(),
  cardCanceling: plan({
    state: "canceling",
    renews: false,
    cancelAtPeriodEnd: true,
    actions: { ...noSub, canResume: true, canManageBilling: true },
    autopay: card(false),
  }),
  pastDue: plan({
    state: "past_due",
    billingStatus: "past_due",
    graceEndsAt: GRACE,
    autopay: { ...card(true), nextChargeAt: null },
    continuePrompt: prompt("payment_failed"),
  }),
  walletOff: plan({ actions: noSub, renews: false, autopay: wallet(false) }),
  walletOn: plan({ actions: noSub, renews: false, autopay: wallet(true) }),
  walletFailed: plan({ actions: noSub, renews: false, autopay: wallet(true), continuePrompt: prompt("autopay_failed") }),
  prepaid: plan({ actions: noSub, renews: false, billingInterval: "one_time", autopay: NONE }),
  adminNoEnd: plan({ actions: noSub, renews: false, periodEnd: null, lastPaymentMethod: "admin", autopay: NONE }),
  free: plan({ planId: "free", planLabel: "Free", actions: noSub, renews: false, periodEnd: null, billingInterval: null, billingStatus: null, autopay: NONE }),
  ended: plan({
    planId: "free",
    planLabel: "Free",
    actions: noSub,
    renews: false,
    periodEnd: null,
    billingInterval: null,
    billingStatus: null,
    autopay: NONE,
    lapsedAt: END,
    lapsedPlan: "plus_5gb",
    continuePrompt: prompt("ended"),
  }),
};

const pairs = (info: StoragePlanInfo) => managePlanActions(info, "android").map((a) => [a.id, a.target]);

describe("managePlanActions on Android: one button per need, each on its exact page", () => {
  it.each([
    ["cardRenewing", [["manageAutoRenew", "autopay"], ["billing", "billing"], ["changePlan", "plans"]]],
    ["cardCanceling", [["keepPlan", "autopay"], ["billing", "billing"], ["changePlan", "plans"]]],
    ["pastDue", [["updatePayment", "billing"], ["manageAutoRenew", "autopay"]]],
    ["walletOff", [["renew", "renew"], ["turnOnAutoRenew", "autopay"], ["changePlan", "plans"]]],
    ["walletOn", [["manageAutoRenew", "autopay"], ["changePlan", "plans"]]],
    ["walletFailed", [["renew", "renew"], ["manageAutoRenew", "autopay"], ["changePlan", "plans"]]],
    ["prepaid", [["renew", "renew"], ["changePlan", "plans"]]],
    ["adminNoEnd", [["changePlan", "plans"]]],
    ["free", [["choosePlan", "plans"]]],
    ["ended", [["choosePlan", "renew"]]],
  ])("%s", (name, expected) => {
    expect(pairs(STATES[name])).toEqual(expected);
  });

  it("a full locker does not hide Keep plan (the server reports over_quota, not canceling)", () => {
    expect(pairs({ ...STATES.cardCanceling, state: "over_quota" })[0]).toEqual(["keepPlan", "autopay"]);
  });

  it("payment failed on a cancelled plan offers both fixes", () => {
    const info = { ...STATES.pastDue, autopay: card(false), actions: STATES.cardCanceling.actions };
    expect(pairs(info)).toEqual([["updatePayment", "billing"], ["keepPlan", "autopay"]]);
  });
});

describe("iOS: same information, no way to act", () => {
  it.each(Object.keys(STATES))("%s has zero actions and carries no link", (name) => {
    expect(managePlanActions(STATES[name], "ios")).toEqual([]);
    expect(JSON.stringify(managePlanInfo(STATES[name]))).not.toMatch(/http|www\.|netqwix/i);
  });

  it("stays at zero with the purchase flag on, and for an unknown platform", () => {
    const before = process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
    process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = "true";
    try {
      expect(managePlanActions(STATES.pastDue, "ios")).toEqual([]);
      expect(managePlanActions(STATES.pastDue, undefined)).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
      else process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = before;
    }
  });
});

describe("managePlanInfo", () => {
  it("card plan that renews: every fact is present", () => {
    expect(managePlanInfo(STATES.cardRenewing)).toEqual({
      planLabel: "Plus",
      quotaBytes: 5 * GB,
      interval: "monthly",
      status: "active",
      date: { kind: "renewsOn", iso: END },
      nextCharge: { amountCents: 399, currency: "GBP" },
      paidWith: "card",
      autoRenew: true,
    });
  });

  it.each([
    ["cardCanceling", "notRenewing", { kind: "endsOn", iso: END }, "card", false],
    ["pastDue", "paymentFailed", { kind: "accessUntil", iso: GRACE }, "card", true],
    ["walletOff", "notRenewing", { kind: "endsOn", iso: END }, "wallet", false],
    ["walletOn", "active", { kind: "renewsOn", iso: END }, "wallet", true],
    ["walletFailed", "renewalFailed", { kind: "endsOn", iso: END }, "wallet", true],
    ["prepaid", "notRenewing", { kind: "endsOn", iso: END }, null, false],
    ["adminNoEnd", "active", null, null, null],
    ["free", "active", null, null, null],
    ["ended", "ended", { kind: "endedOn", iso: END }, null, null],
  ])("%s", (name, status, date, paidWith, autoRenew) => {
    expect(managePlanInfo(STATES[name])).toMatchObject({ status, date, paidWith, autoRenew });
  });

  it("never quotes a price when nothing will be charged", () => {
    for (const name of ["cardCanceling", "walletOff", "prepaid", "adminNoEnd", "free", "ended"]) {
      expect(managePlanInfo(STATES[name]).nextCharge).toBeNull();
    }
  });

  it("a scheduled plan change is charged at the new plan's price", () => {
    const scheduledChange = { plan: "pro_10gb", planLabel: "Pro", interval: "yearly", at: END, quotaBytes: null };
    expect(managePlanInfo(plan({ scheduledChange })).nextCharge).toEqual({ amountCents: 8600, currency: "GBP" });
    expect(managePlanInfo(plan({ scheduledChange: { ...scheduledChange, plan: "gone" } })).nextCharge).toBeNull();
  });

  it("an admin grant is not described as billed", () => {
    expect(managePlanInfo(STATES.adminNoEnd).interval).toBeNull();
  });

  it("a server without the autopay block still says whether the plan renews", () => {
    expect(managePlanInfo(plan({ autopay: undefined }))).toMatchObject({ autoRenew: true, status: "active", nextCharge: null });
  });
});

describe("waiting for the website", () => {
  it("the wait id changes when the plan does, and only then", () => {
    const before = planWaitId(STATES.walletOff);
    expect(planWaitId({ ...STATES.walletOff, usedBytes: 2 * GB })).toEqual(before);
    for (const after of [
      { ...STATES.walletOff, periodEnd: "2027-02-05T23:30:00.000Z" },
      { ...STATES.walletOff, planId: "pro_10gb" },
      STATES.walletOn,
      STATES.cardCanceling,
      STATES.pastDue,
    ]) {
      expect(planWaitId(after)).not.toEqual(before);
    }
  });

  it("speaks of a payment only when one is expected", () => {
    const pays = "plans.continue.waiting.title";
    const neutral = "plans.continue.waitingAutopay.title";
    expect(settingsWaitCopyKeys("waiting", "renew", STATES.walletOff).title).toBe(pays);
    expect(settingsWaitCopyKeys("waiting", "billing", STATES.pastDue).title).toBe(pays);
    expect(settingsWaitCopyKeys("waiting", "plans", STATES.free).title).toBe(pays);
    expect(settingsWaitCopyKeys("waiting", "billing", STATES.cardRenewing).title).toBe(neutral);
    expect(settingsWaitCopyKeys("waiting", "plans", STATES.cardRenewing).title).toBe(neutral);
    expect(settingsWaitCopyKeys("waiting", "autopay", STATES.walletOff).title).toBe(neutral);
  });
});
