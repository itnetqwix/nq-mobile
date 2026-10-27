export type PlanNudgeVariant = "soft" | "strong" | "blocked" | "pastDue";

export type PlanNudgeSurface = "locker" | "home" | "menu" | "wallet";

export const NUDGE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

type NudgeInput = {
  pct: number;
  planId?: string | null;
  billingStatus?: string | null;
  /** Set when an upload was just rejected for lack of space. */
  blocked?: boolean;
};

/**
 * Decide whether a plan nudge helps right now. Healthy accounts get nothing:
 * a nudge only appears when the user is close to a real problem.
 */
export function planNudgeVariant({ pct, planId, billingStatus, blocked }: NudgeInput): PlanNudgeVariant | null {
  if (billingStatus === "past_due") return "pastDue";
  if (blocked) return "blocked";
  // The top tier has nothing to upgrade to; usage warnings still show elsewhere.
  if (planId === "max_25gb") return null;
  if (pct >= 90) return "strong";
  if (pct >= 70) return "soft";
  return null;
}

/** Past-due and blocked states are never snoozed; they are real problems. */
export function isNudgeSnoozed(
  variant: PlanNudgeVariant,
  dismissedAt: number | null,
  now: number = Date.now()
): boolean {
  if (variant === "pastDue" || variant === "blocked") return false;
  if (!dismissedAt) return false;
  return now - dismissedAt < NUDGE_COOLDOWN_MS;
}

/** Only the home dashboard is restricted to the serious states. */
export function surfaceAllows(surface: PlanNudgeSurface, variant: PlanNudgeVariant): boolean {
  if (surface === "home") return variant === "strong" || variant === "pastDue" || variant === "blocked";
  return true;
}
