import type { PlanOpenReason } from "./PlanSheetContext";

/**
 * Upgrade-prompt decision engine. One pure function holds every "when" rule so all
 * surfaces (post-lesson card, locked features, locker/menu cards) behave the same.
 *
 * Principles: never interrupt a lesson, never on iOS (Guideline 3.1.1), at most one
 * non-urgent prompt a week, silence after a dismiss, nothing for the top tier, and
 * never block the user's task. Urgent states (payment problem, upload rejected)
 * bypass the caps because the user is stuck right now.
 */

export type UpgradeTrigger =
  | "recording" // free user, lesson recording is a paid feature
  | "uploadBlocked" // upload just rejected for lack of space (urgent)
  | "tierNext" // storage nearing the limit of the current tier
  | "pastDue" // payment failed (urgent)
  | "endingSoon" // plan set to end at period end
  | "winBack"; // plan lapsed back to free

export const PLAN_ORDER = ["free", "plus_5gb", "pro_10gb", "max_25gb"] as const;
export type PlanTierId = (typeof PLAN_ORDER)[number];

const DAY = 24 * 60 * 60 * 1000;
export const GLOBAL_CAP_MS = 7 * DAY;
export const TRIGGER_SILENCE_MS = 30 * DAY;
export const MIN_ACCOUNT_AGE_DAYS = 3;
export const WIN_BACK_AFTER_DAYS = 7;
/** Storage % at which each tier starts suggesting the next one. */
export const TIER_THRESHOLD: Record<string, number> = { free: 70, plus_5gb: 80, pro_10gb: 85 };

const URGENT: ReadonlySet<UpgradeTrigger> = new Set(["pastDue", "uploadBlocked"]);
export const isUrgentTrigger = (t: UpgradeTrigger) => URGENT.has(t);

export type NudgeState = {
  /** Last time a non-urgent prompt was shown (any trigger). */
  lastShownAt: number | null;
  /** Last dismissal per trigger. */
  dismissedAt: Record<string, number>;
};

export type UpgradeNudgeInput = {
  trigger: UpgradeTrigger;
  now: number;
  state: NudgeState;
  platformCanSell: boolean;
  inLiveLesson: boolean;
  accountAgeDays: number;
  planId?: string | null;
  pct?: number;
  recordingEnabled?: boolean;
  billingStatus?: "active" | "past_due" | "canceled" | null;
  cancelAtPeriodEnd?: boolean;
  /** Server says the paid plan will end without renewing (prepaid, autopay off, or cancelling). */
  willEnd?: boolean;
  /** Days since the paid plan lapsed back to free; null when unknown/not lapsed. */
  daysSinceLapse?: number | null;
};

export type UpgradeDecision = {
  trigger: UpgradeTrigger;
  reason: PlanOpenReason;
  suggestedPlanId: string | null;
  urgent: boolean;
  dismissible: boolean;
};

export function nextTier(planId?: string | null): string | null {
  const i = PLAN_ORDER.indexOf((planId ?? "free") as PlanTierId);
  if (i < 0 || i >= PLAN_ORDER.length - 1) return null;
  return PLAN_ORDER[i + 1];
}

/** Per-trigger eligibility on the account itself, ignoring caps. */
function eligible(i: UpgradeNudgeInput): { reason: PlanOpenReason; suggested: string | null } | null {
  const plan = i.planId ?? "free";
  const top = plan === "max_25gb";
  switch (i.trigger) {
    case "pastDue":
      return i.billingStatus === "past_due" ? { reason: "pastDue", suggested: null } : null;
    case "uploadBlocked":
      return { reason: "uploadBlocked", suggested: nextTier(plan) };
    case "recording":
      return plan === "free" && i.recordingEnabled === false
        ? { reason: "recording", suggested: "plus_5gb" }
        : null;
    case "tierNext": {
      const threshold = TIER_THRESHOLD[plan];
      if (top || threshold == null || (i.pct ?? 0) < threshold) return null;
      return { reason: (i.pct ?? 0) >= 90 ? "storageFull" : "nextTier", suggested: nextTier(plan) };
    }
    case "endingSoon":
      return (i.cancelAtPeriodEnd || i.willEnd) && plan !== "free" ? { reason: "endingSoon", suggested: plan } : null;
    case "winBack":
      return plan === "free" &&
        i.daysSinceLapse != null &&
        i.daysSinceLapse >= WIN_BACK_AFTER_DAYS
        ? { reason: "winBack", suggested: "plus_5gb" }
        : null;
  }
}

export function decideUpgradeNudge(i: UpgradeNudgeInput): UpgradeDecision | null {
  if (!i.platformCanSell) return null;
  if (i.inLiveLesson) return null;
  const e = eligible(i);
  if (!e) return null;
  const urgent = isUrgentTrigger(i.trigger);
  if (!urgent) {
    if (i.accountAgeDays < MIN_ACCOUNT_AGE_DAYS) return null;
    if (i.state.lastShownAt && i.now - i.state.lastShownAt < GLOBAL_CAP_MS) return null;
    const dismissed = i.state.dismissedAt[i.trigger];
    if (dismissed && i.now - dismissed < TRIGGER_SILENCE_MS) return null;
  }
  return {
    trigger: i.trigger,
    reason: e.reason,
    suggestedPlanId: e.suggested,
    urgent,
    dismissible: !urgent,
  };
}

/** Combine local and server memory, keeping whichever is more recent / stricter. */
export function mergeNudgeState(local: NudgeState, server: NudgeState | null): NudgeState {
  if (!server) return local;
  const dismissedAt = { ...local.dismissedAt };
  for (const [k, v] of Object.entries(server.dismissedAt ?? {})) {
    dismissedAt[k] = Math.max(dismissedAt[k] ?? 0, v);
  }
  const a = local.lastShownAt;
  const b = server.lastShownAt;
  return { lastShownAt: a == null ? b ?? null : b == null ? a : Math.max(a, b), dismissedAt };
}
