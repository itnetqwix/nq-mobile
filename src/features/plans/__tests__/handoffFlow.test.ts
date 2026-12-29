import ar from "../../../i18n/locales/ar.json";
import de from "../../../i18n/locales/de.json";
import en from "../../../i18n/locales/en.json";
import es from "../../../i18n/locales/es.json";
import fr from "../../../i18n/locales/fr.json";
import ja from "../../../i18n/locales/ja.json";
import ko from "../../../i18n/locales/ko.json";
import ru from "../../../i18n/locales/ru.json";
import zh from "../../../i18n/locales/zh.json";
import { autopayControlFor, handoffTargetFor, IDLE_WAIT, waitCopyKeys, waitReducer, type WaitPromptId, type WaitState } from "../handoffFlow";

describe("handoffTargetFor", () => {
  it("maps each prompt kind to its web page", () => {
    expect(handoffTargetFor("payment_failed", false)).toBe("billing");
    expect(handoffTargetFor("ending", false)).toBe("renew");
    expect(handoffTargetFor("autopay_failed", false)).toBe("renew");
    expect(handoffTargetFor("ended", false)).toBe("renew");
    expect(handoffTargetFor("renews_soon", false)).toBe("autopay");
  });
  it("cancelled-but-active keeps the in-app resume, no web page", () => {
    expect(handoffTargetFor("ending", true)).toBeNull();
  });
  it("canResume does not change the other kinds", () => {
    expect(handoffTargetFor("payment_failed", true)).toBe("billing");
    expect(handoffTargetFor("ended", true)).toBe("renew");
  });
});

const P: WaitPromptId = { kind: "ending", periodKey: "ending:1", autopay: false };
const opened = (target: "renew" | "billing" | "plans" | "autopay" = "renew", prompt = P): WaitState =>
  waitReducer(IDLE_WAIT, { type: "opened", target, prompt });

describe("autopayControlFor (auto-renew in the continue sheet)", () => {
  const wallet = (enabled: boolean) => ({ enabled, method: "wallet" as const, canToggle: true });
  const ANDROID_STORE = { canPurchase: false, canHandOff: true };
  const ANDROID_FLAG = { canPurchase: true, canHandOff: true };
  const IOS_STORE = { canPurchase: false, canHandOff: false };

  it("android store build: turning on is offered on the website only, never in the app", () => {
    expect(autopayControlFor("ending", wallet(false), ANDROID_STORE)).toBe("web");
    expect(autopayControlFor("autopay_failed", wallet(false), ANDROID_STORE)).toBe("web");
  });
  it("purchase flag set: the in-app switch, as before", () => {
    expect(autopayControlFor("ending", wallet(false), ANDROID_FLAG)).toBe("switch");
  });
  it("ios store build: no way to turn it on", () => {
    expect(autopayControlFor("ending", wallet(false), IOS_STORE)).toBeNull();
  });
  it("turning it off is not a purchase: in the app on every platform", () => {
    for (const env of [ANDROID_STORE, ANDROID_FLAG, IOS_STORE]) {
      expect(autopayControlFor("autopay_failed", wallet(true), env)).toBe("switch");
    }
  });
  it("only wallet plans that can toggle, on an ending or failed renewal", () => {
    for (const kind of ["payment_failed", "renews_soon", "ended"] as const) {
      expect(autopayControlFor(kind, wallet(false), ANDROID_FLAG)).toBeNull();
    }
    expect(autopayControlFor("ending", { ...wallet(false), canToggle: false }, ANDROID_STORE)).toBeNull();
    expect(autopayControlFor("ending", { ...wallet(false), method: "card" }, ANDROID_STORE)).toBeNull();
    expect(autopayControlFor("ending", undefined, ANDROID_STORE)).toBeNull();
  });
});

describe("waitReducer", () => {
  it("opened: waiting, remembers target and the prompt it started from", () => {
    expect(opened("renew")).toEqual({ phase: "waiting", target: "renew", baseline: P });
  });

  it("returned with the same prompt: slow (payment not visible yet)", () => {
    const s = waitReducer(opened(), { type: "returned", current: { ...P } });
    expect(s.phase).toBe("slow");
    expect(s.target).toBe("renew");
  });

  it("returned with the prompt gone or moved on: idle (baseline cleared)", () => {
    expect(waitReducer(opened(), { type: "returned", current: null })).toEqual(IDLE_WAIT);
    expect(waitReducer(opened(), { type: "returned", current: undefined })).toEqual(IDLE_WAIT);
    expect(waitReducer(opened(), { type: "returned", current: { ...P, kind: "renews_soon" } })).toEqual(IDLE_WAIT);
    expect(waitReducer(opened(), { type: "returned", current: { ...P, periodKey: "ending:2" } })).toEqual(IDLE_WAIT);
  });

  it("slow can be refreshed again and then resolves", () => {
    const slow = waitReducer(opened(), { type: "returned", current: P });
    expect(waitReducer(slow, { type: "returned", current: P }).phase).toBe("slow");
    expect(waitReducer(slow, { type: "returned", current: null })).toEqual(IDLE_WAIT);
  });

  it("slow can reopen the web: back to waiting with a fresh baseline", () => {
    const slow = waitReducer(opened(), { type: "returned", current: P });
    const again = waitReducer(slow, { type: "opened", target: "renew", prompt: P });
    expect(again.phase).toBe("waiting");
  });

  it("cancel from waiting or slow returns to idle", () => {
    expect(waitReducer(opened(), { type: "cancel" })).toEqual(IDLE_WAIT);
    const slow = waitReducer(opened(), { type: "returned", current: P });
    expect(waitReducer(slow, { type: "cancel" })).toEqual(IDLE_WAIT);
  });

  it("promptChanged (a different prompt is on screen) resets to idle", () => {
    expect(waitReducer(opened(), { type: "promptChanged" })).toEqual(IDLE_WAIT);
  });

  it("autopay target: an unchanged auto-renew flag is unchanged, a flipped one is done", () => {
    const base: WaitPromptId = { kind: "renews_soon", periodKey: "renews:1", autopay: true };
    const s = opened("autopay", base);
    expect(waitReducer(s, { type: "returned", current: { ...base } }).phase).toBe("slow");
    expect(waitReducer(s, { type: "returned", current: { ...base, autopay: false } })).toEqual(IDLE_WAIT);
  });

  it("non-autopay targets ignore the auto-renew flag", () => {
    const s = opened("renew");
    expect(waitReducer(s, { type: "returned", current: { ...P, autopay: true } }).phase).toBe("slow");
  });

  it("a page opened only to look: back to idle on return, even with nothing changed", () => {
    const s = waitReducer(IDLE_WAIT, { type: "opened", target: "billing", prompt: P, expectsChange: false });
    expect(s.phase).toBe("waiting");
    expect(waitReducer(s, { type: "returned", current: { ...P } })).toEqual(IDLE_WAIT);
  });

  it("returned while idle is a no-op", () => {
    expect(waitReducer(IDLE_WAIT, { type: "returned", current: P })).toBe(IDLE_WAIT);
  });
});

describe("waitCopyKeys", () => {
  it("payment targets talk about payment", () => {
    expect(waitCopyKeys("waiting", "renew").title).toBe("plans.continue.waiting.title");
    expect(waitCopyKeys("slow", "billing")).toEqual({ title: "plans.continue.slow.title", body: "plans.continue.slow.body" });
  });
  it("auto-renew changes never mention payment", () => {
    expect(waitCopyKeys("waiting", "autopay")).toEqual({
      title: "plans.continue.waitingAutopay.title",
      body: "plans.continue.waitingAutopay.body",
    });
    expect(waitCopyKeys("slow", "autopay")).toEqual({
      title: "plans.continue.slowAutopay.title",
      body: "plans.continue.slowAutopay.body",
    });
  });
});

/** Stem of each locale's word for "payment / pay". Auto-renew copy must never contain it. */
const PAYMENT_WORD: Record<string, RegExp> = {
  en: /pay/i,
  es: /pag/i,
  fr: /paie|pay[ée]/i,
  de: /zahl/i,
  ja: /支払|決済/,
  ko: /결제/,
  ru: /оплат|плат/i,
  zh: /付款|支付|付费/,
  ar: /دفع|الدفع/,
};
const LOCALES: Record<string, { plans: { continue: Record<string, Record<string, string>> } }> = {
  en, es, fr, de, ja, ko, ru, zh, ar,
} as never;

describe("auto-renew wait copy has no payment wording in any locale", () => {
  for (const [code, tree] of Object.entries(LOCALES)) {
    it(code, () => {
      const c = tree.plans.continue;
      const keys = [
        waitCopyKeys("waiting", "autopay"),
        waitCopyKeys("slow", "autopay"),
      ].flatMap((k) => [k.title, k.body]);
      for (const key of new Set(keys)) {
        const text = key.split(".").reduce<unknown>((n, part) => (n as Record<string, unknown>)?.[part], tree) as string;
        expect(typeof text).toBe("string");
        expect(text).not.toMatch(PAYMENT_WORD[code]);
      }
      expect(c.waitingAutopay.body).toBeTruthy();
    });
  }
});
