import type { StorageAutopay, StorageContinuePrompt, StoragePlanInfo } from "../../home/api/homeApi";
import en from "../../../i18n/locales/en.json";
import ar from "../../../i18n/locales/ar.json";
import de from "../../../i18n/locales/de.json";
import es from "../../../i18n/locales/es.json";
import fr from "../../../i18n/locales/fr.json";
import ja from "../../../i18n/locales/ja.json";
import ko from "../../../i18n/locales/ko.json";
import ru from "../../../i18n/locales/ru.json";
import zh from "../../../i18n/locales/zh.json";
import {
  CONTROL_LABEL,
  managePlanActions,
  managePlanControls,
  managePlanInfo,
  planWaitId,
  settingsExpectsChange,
  settingsWaitCopyKeys,
} from "../lib/managePlanActions";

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
    ["cardRenewing", [["billing", "billing"], ["changePlan", "plans"]]],
    ["cardCanceling", [["billing", "billing"], ["changePlan", "plans"]]],
    ["pastDue", [["updatePayment", "billing"]]],
    ["walletOff", [["renew", "renew"], ["turnOnAutoRenew", "autopay"], ["changePlan", "plans"]]],
    ["walletOn", [["changePlan", "plans"]]],
    ["walletFailed", [["renew", "renew"], ["changePlan", "plans"]]],
    ["prepaid", [["renew", "renew"], ["changePlan", "plans"]]],
    ["adminNoEnd", [["changePlan", "plans"]]],
    ["free", [["choosePlan", "plans"]]],
    ["ended", [["choosePlan", "renew"]]],
  ])("%s", (name, expected) => {
    expect(pairs(STATES[name])).toEqual(expected);
  });

  it("a cancelled plan is resumed in the app, so the website is not offered for it", () => {
    for (const info of [STATES.cardCanceling, { ...STATES.pastDue, autopay: card(false), actions: STATES.cardCanceling.actions }]) {
      expect(managePlanActions(info, "android").map((a) => a.target)).not.toContain("autopay");
      expect(managePlanControls(info)).toContain("resumePlan");
    }
  });

  it("each button's text matches the page it opens", () => {
    const seen = new Map<string, Set<string>>();
    for (const info of Object.values(STATES)) {
      for (const a of managePlanActions(info, "android")) {
        const label = text(en, a.labelKey);
        seen.set(label, (seen.get(label) ?? new Set()).add(a.target));
      }
    }
    expect(Object.fromEntries([...seen].map(([k, v]) => [k, [...v].sort()]))).toEqual({
      "Renew now": ["renew"],
      "Turn on auto-renew": ["autopay"],
      "Update payment": ["billing"],
      "Billing and invoices": ["billing"],
      "Change plan": ["plans"],
      "Choose a plan": ["plans", "renew"],
    });
  });
});

describe("managePlanControls: stopping or undoing never needs the website, on any platform", () => {
  const scheduledChange = { plan: "pro_10gb", planLabel: "Pro", interval: "monthly", at: END, quotaBytes: null };

  it.each([
    ["cardRenewing", ["turnOffAutoRenew"]],
    ["cardCanceling", ["resumePlan"]],
    ["pastDue", ["turnOffAutoRenew"]],
    ["walletOff", []],
    ["walletOn", ["turnOffAutoRenew"]],
    ["walletFailed", ["turnOffAutoRenew"]],
    ["prepaid", []],
    ["adminNoEnd", []],
    ["free", []],
    ["ended", []],
  ])("%s", (name, expected) => {
    expect(managePlanControls(STATES[name])).toEqual(expected);
  });

  it("takes no platform, so iOS and Android cannot differ", () => {
    expect(managePlanControls).toHaveLength(1);
  });

  it("a scheduled change can be dropped", () => {
    expect(managePlanControls(plan({ scheduledChange }))).toEqual(["keepCurrentPlan", "turnOffAutoRenew"]);
  });

  it("a server without the autopay switch still offers cancel", () => {
    expect(managePlanControls(plan({ autopay: undefined }))).toEqual(["cancelPlan"]);
  });

  it("a full locker does not hide resume (the server reports over_quota, not canceling)", () => {
    expect(managePlanControls({ ...STATES.cardCanceling, state: "over_quota" })).toEqual(["resumePlan"]);
  });

  it("nobody who will be charged is left without a way to stop it", () => {
    for (const info of Object.values(STATES)) {
      if (info.autopay?.enabled) expect(managePlanControls(info)).toContain("turnOffAutoRenew");
    }
  });
});

/** What iOS users read around these controls must not steer to a purchase (Apple 3.1.1). */
const STEERING: Record<string, { tree: unknown; words: RegExp }> = {
  en: { tree: en, words: /web|site|netqwix|price|\bpay|buy|purchas|subscrib|upgrade|\$/i },
  ar: { tree: ar, words: /موقع|سعر|شراء|ادفع|اشترك|ترقية/ },
  de: { tree: de, words: /web|preis|kauf|zahl|abonn|upgrade/i },
  es: { tree: es, words: /web|sitio|precio|compra|pag|suscr/i },
  fr: { tree: fr, words: /web|site|prix|achet|pay|abonn/i },
  ja: { tree: ja, words: /ウェブ|サイト|価格|購入|支払|アップグレード/ },
  ko: { tree: ko, words: /웹|사이트|가격|구매|결제|업그레이드/ },
  ru: { tree: ru, words: /сайт|цен|куп|оплат|плат[её]ж|подпис/i },
  zh: { tree: zh, words: /网站|网页|价格|购买|支付|付款|升级/ },
};
const text = (tree: unknown, key: string) =>
  key.split(".").reduce<unknown>((n, part) => (n as Record<string, unknown>)?.[part], tree) as string;

describe("copy of the in-app controls", () => {
  const keys = [
    ...Object.values(CONTROL_LABEL),
    "plans.autopay.turnOffTitle",
    "plans.autopay.turnOffBody",
    "plans.autopay.turnOff",
    "plans.autopay.keepOn",
    "plans.manage.cancelTitle",
    "plans.manage.cancelBody",
    "plans.manage.cancelBodyNoDate",
  ];
  it.each(Object.keys(STEERING))("%s: exists and never mentions the website, a price or buying", (code) => {
    const { tree, words } = STEERING[code];
    for (const key of keys) {
      expect(typeof text(tree, key)).toBe("string");
      expect(text(tree, key)).not.toMatch(words);
    }
    expect(text(tree, "plans.autopay.turnOffBody")).toContain("{{date}}");
  });
});

describe("iOS: zero purchase actions", () => {
  it.each(Object.keys(STATES))("%s has zero purchase actions and carries no link", (name) => {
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

  it("a failed renewal has no next charge to promise", () => {
    expect(managePlanInfo(STATES.walletFailed).nextCharge).toBeNull();
    expect(managePlanInfo(STATES.pastDue).nextCharge).toBeNull();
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
    expect(settingsWaitCopyKeys("waiting", "billing", STATES.cardRenewing).title).toBe(neutral);
    expect(settingsWaitCopyKeys("waiting", "plans", STATES.free).title).toBe(neutral);
    expect(settingsWaitCopyKeys("waiting", "autopay", STATES.walletOff).title).toBe(neutral);
  });

  it("waits only for a page opened to change something", () => {
    expect(settingsExpectsChange("renew", STATES.walletOff)).toBe(true);
    expect(settingsExpectsChange("autopay", STATES.walletOff)).toBe(true);
    expect(settingsExpectsChange("billing", STATES.pastDue)).toBe(true);
    expect(settingsExpectsChange("billing", STATES.cardRenewing)).toBe(false);
    expect(settingsExpectsChange("plans", STATES.cardRenewing)).toBe(false);
    expect(settingsExpectsChange("plans", STATES.free)).toBe(false);
  });
});
