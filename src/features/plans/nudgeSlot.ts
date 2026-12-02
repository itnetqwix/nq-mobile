/**
 * App-wide coordination so several mounted cards never show more than one non-urgent
 * prompt at once, and urgent prompts are logged once per session.
 */
let owner: symbol | null = null;
const reported = new Set<string>();

/** Take the single non-urgent slot. Returns false when another card already holds it. */
export function claimNonUrgentSlot(id: symbol): boolean {
  if (owner && owner !== id) return false;
  owner = id;
  return true;
}

export function releaseNonUrgentSlot(id: symbol): void {
  if (owner === id) owner = null;
}

/** True the first time `key` is seen this app session. */
export function firstReportThisSession(key: string): boolean {
  if (reported.has(key)) return false;
  reported.add(key);
  return true;
}

/** Test helper. */
export function resetNudgeSlotForTests(): void {
  owner = null;
  reported.clear();
}
