import {
  DAILY_MS,
  decideContinuePrompt,
  EMPTY_CONTINUE_STATE,
  markContinueShown,
  markContinueSnoozed,
  MAX_PER_PERIOD,
  pruneContinueState,
  type ContinueGate,
} from "../continuePolicy";
import type { StorageContinuePrompt } from "../../home/api/homeApi";

const NOW = 1_800_000_000_000;
const prompt = (over: Partial<StorageContinuePrompt> = {}): StorageContinuePrompt => ({
  kind: "ending",
  endsAt: null,
  daysLeft: 3,
  autopay: false,
  autopayMethod: "wallet",
  periodKey: "ending:1",
  ...over,
});
const gate = (over: Partial<ContinueGate> = {}): ContinueGate => ({
  prompt: prompt(),
  state: EMPTY_CONTINUE_STATE,
  now: NOW,
  signedIn: true,
  platformCanSell: true,
  inLiveLesson: false,
  busy: false,
  ...over,
});

describe("decideContinuePrompt", () => {
  it("shows an actionable sheet for a signed-in Android user", () => {
    expect(decideContinuePrompt(gate())).toMatchObject({ variant: "actionable" });
  });
  it("stays silent without a server prompt, when signed out, in a lesson, or while busy", () => {
    expect(decideContinuePrompt(gate({ prompt: null }))).toBeNull();
    expect(decideContinuePrompt(gate({ signedIn: false }))).toBeNull();
    expect(decideContinuePrompt(gate({ inLiveLesson: true }))).toBeNull();
    expect(decideContinuePrompt(gate({ busy: true }))).toBeNull();
  });
  it("iOS gets information only, and no 'renews soon' interruption at all", () => {
    expect(decideContinuePrompt(gate({ platformCanSell: false }))).toMatchObject({ variant: "info" });
    expect(decideContinuePrompt(gate({ platformCanSell: false, prompt: prompt({ kind: "renews_soon" }) }))).toBeNull();
  });
  it("once a day per kind", () => {
    const shown = markContinueShown(EMPTY_CONTINUE_STATE, prompt(), NOW);
    expect(decideContinuePrompt(gate({ state: shown, now: NOW + DAILY_MS - 1 }))).toBeNull();
    expect(decideContinuePrompt(gate({ state: shown, now: NOW + DAILY_MS + 1 }))).not.toBeNull();
  });
  it("a different kind is not blocked by another kind's daily cap", () => {
    const shown = markContinueShown(EMPTY_CONTINUE_STATE, prompt({ kind: "ending" }), NOW);
    expect(decideContinuePrompt(gate({ state: shown, prompt: prompt({ kind: "payment_failed", periodKey: "pd:1" }) }))).not.toBeNull();
  });
  it("'Remind me later' snoozes for 24h", () => {
    const s = markContinueSnoozed(EMPTY_CONTINUE_STATE, prompt(), NOW);
    expect(decideContinuePrompt(gate({ state: s, now: NOW + 3_600_000 }))).toBeNull();
    expect(decideContinuePrompt(gate({ state: s, now: NOW + DAILY_MS + 1 }))).not.toBeNull();
  });
  it("stops after 3 showings in one billing period", () => {
    let s = EMPTY_CONTINUE_STATE;
    for (let i = 0; i < MAX_PER_PERIOD; i++) s = markContinueShown(s, prompt(), NOW + i * 2 * DAILY_MS);
    expect(decideContinuePrompt(gate({ state: s, now: NOW + 10 * DAILY_MS }))).toBeNull();
  });
  it("a renewal (new period key) starts the count again", () => {
    let s = EMPTY_CONTINUE_STATE;
    for (let i = 0; i < MAX_PER_PERIOD; i++) s = markContinueShown(s, prompt(), NOW + i * 2 * DAILY_MS);
    expect(decideContinuePrompt(gate({ state: s, now: NOW + 40 * DAILY_MS, prompt: prompt({ periodKey: "ending:2" }) }))).not.toBeNull();
  });
});

describe("pruneContinueState", () => {
  it("bounds the stored period counters", () => {
    const perPeriod = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, 1]));
    const pruned = pruneContinueState({ byKind: {}, perPeriod }, "active");
    expect(Object.keys(pruned.perPeriod).length).toBeLessThanOrEqual(9);
    expect(pruned.perPeriod.active).toBeUndefined();
  });
});
