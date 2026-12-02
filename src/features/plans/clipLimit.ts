import type { StoragePlanInfo } from "../home/api/homeApi";

type PlanRow = StoragePlanInfo["plans"][number];

/** Largest single video a plan accepts for this role (trainers get a higher cap on every tier). */
export function planClipLimit(plan: Pick<PlanRow, "entitlements">, role: "trainer" | "trainee"): number | null {
  const e = (plan.entitlements ?? {}) as Record<string, unknown>;
  const raw = role === "trainer" ? e.maxClipFileBytesTrainer ?? e.maxClipFileBytes : e.maxClipFileBytes;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The smallest paid plan above the user's own that would actually accept this file.
 * Null when no plan helps (so we never show a button that can't fix the problem).
 */
export function suggestPlanForClip(
  info: Pick<StoragePlanInfo, "plans" | "planId" | "role">,
  fileBytes: number
): { planId: string; label: string; limitBytes: number } | null {
  const role = info.role === "trainer" ? "trainer" : "trainee";
  const order = ["free", "plus_5gb", "pro_10gb", "max_25gb"];
  const currentIdx = order.indexOf(info.planId);
  const candidates = info.plans
    .filter((p) => order.indexOf(p.id) > currentIdx)
    .map((p) => ({ planId: p.id, label: p.label, limitBytes: planClipLimit(p, role) ?? 0 }))
    .filter((p) => p.limitBytes >= fileBytes)
    .sort((a, b) => order.indexOf(a.planId) - order.indexOf(b.planId));
  return candidates[0] ?? null;
}
