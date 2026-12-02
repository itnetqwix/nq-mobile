import type { ContinuePromptKind, StorageContinuePrompt } from "../home/api/homeApi";

/**
 * When may the "continue your plan" sheet appear? The SERVER decides whether the user is in a
 * renewal moment (`continuePrompt`); this decides whether this device may interrupt them now.
 * Pure on purpose: every cap is unit-tested with a fake clock.
 */

const HOUR = 3_600_000;
export const DAILY_MS = 24 * HOUR;
export const SNOOZE_MS = 24 * HOUR;
export const MAX_PER_PERIOD = 3;

export type ContinueState = {
  byKind: Partial<Record<ContinuePromptKind, { lastShownAt: number | null; snoozedUntil: number | null }>>;
  /** Shown count per billing period / failure streak (server `periodKey`). */
  perPeriod: Record<string, number>;
};

export const EMPTY_CONTINUE_STATE: ContinueState = { byKind: {}, perPeriod: {} };

export type ContinueVariant = "actionable" | "info";

export type ContinueGate = {
  prompt: StorageContinuePrompt | null | undefined;
  state: ContinueState;
  now: number;
  signedIn: boolean;
  /** Android / web-like surfaces where plans may be sold; false on iOS (Apple 3.1.1). */
  platformCanSell: boolean;
  inLiveLesson: boolean;
  /** Another money flow (checkout, plan sheet, PIN) is open: never stack on top of it. */
  busy: boolean;
};

/** Kinds that are still useful as plain information where nothing may be sold. */
const INFO_KINDS: ContinuePromptKind[] = ["payment_failed", "ending", "ended", "autopay_failed"];

export function decideContinuePrompt(g: ContinueGate): { variant: ContinueVariant; prompt: StorageContinuePrompt } | null {
  const p = g.prompt;
  if (!p || !g.signedIn || g.inLiveLesson || g.busy) return null;

  // iOS: informational only. No price, button or link; and "renews soon" is not worth an interruption.
  if (!g.platformCanSell && !INFO_KINDS.includes(p.kind)) return null;

  const k = g.state.byKind[p.kind];
  if (k?.snoozedUntil && g.now < k.snoozedUntil) return null;
  if (k?.lastShownAt && g.now - k.lastShownAt < DAILY_MS) return null;
  if ((g.state.perPeriod[p.periodKey] ?? 0) >= MAX_PER_PERIOD) return null;

  return { variant: g.platformCanSell ? "actionable" : "info", prompt: p };
}

export function markContinueShown(s: ContinueState, p: StorageContinuePrompt, now: number): ContinueState {
  const prev = s.byKind[p.kind];
  return {
    byKind: { ...s.byKind, [p.kind]: { lastShownAt: now, snoozedUntil: prev?.snoozedUntil ?? null } },
    perPeriod: { ...s.perPeriod, [p.periodKey]: (s.perPeriod[p.periodKey] ?? 0) + 1 },
  };
}

export function markContinueSnoozed(s: ContinueState, p: StorageContinuePrompt, now: number): ContinueState {
  const prev = s.byKind[p.kind];
  return {
    ...s,
    byKind: { ...s.byKind, [p.kind]: { lastShownAt: prev?.lastShownAt ?? now, snoozedUntil: now + SNOOZE_MS } },
  };
}

/** Keep the map small: drop period counters that can no longer matter. */
export function pruneContinueState(s: ContinueState, activeKey: string | null): ContinueState {
  const keys = Object.keys(s.perPeriod);
  if (keys.length <= 12) return s;
  const keep = keys.slice(-8);
  if (activeKey && !keep.includes(activeKey)) keep.push(activeKey);
  return { ...s, perPeriod: Object.fromEntries(keep.map((k) => [k, s.perPeriod[k]])) };
}
