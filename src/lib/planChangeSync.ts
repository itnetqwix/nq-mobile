import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "./queryKeys";

type PlanInfoLike = {
  planId?: unknown;
  state?: unknown;
  lapsedPlan?: unknown;
  scheduledChange?: { plan?: unknown } | null;
  entitlements?: { analyticsLevel?: unknown } | null;
} | null | undefined;

/**
 * What matters to trainer analytics: the plan, its analytics level and any scheduled change.
 * Two snapshots with the same signature need no refetch of Insights or earnings.
 */
export function planSignature(info: PlanInfoLike): string | null {
  if (!info || typeof info !== "object" || !info.planId) return null;
  return [
    String(info.planId),
    String(info.entitlements?.analyticsLevel ?? ""),
    String(info.state ?? ""),
    String(info.scheduledChange?.plan ?? ""),
    String(info.lapsedPlan ?? ""),
  ].join("|");
}

/** Refetch everything whose content depends on the plan. */
export function invalidatePlanDependents(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: queryKeys.trainer.insights });
  void client.invalidateQueries({ queryKey: ["wallet", "trainerEarningsSeries"] });
}

/**
 * Plan changes happen in many places: in-app purchase, cancel, resume, web checkout, another device.
 * Every one ends with a fresh `GET /user/storage`, so watching that query covers them all: when the
 * plan signature changes, Insights and earnings charts refetch instead of showing the old plan's data.
 * Returns an unsubscribe function.
 */
export function watchPlanChanges(client: QueryClient): () => void {
  let last: string | null = null;
  const isStorageInfo = (key: readonly unknown[]) => key[0] === queryKeys.storage.info[0] && key[1] === queryKeys.storage.info[1];
  return client.getQueryCache().subscribe((event) => {
    if (!isStorageInfo(event.query.queryKey)) return;
    const sig = planSignature(event.query.state.data as PlanInfoLike);
    if (event.type === "added") {
      // Restored from the persisted cache: remember it, but it is not news.
      if (sig) last = sig;
      return;
    }
    if (event.type !== "updated" || event.action.type !== "success" || !sig) return;
    const prev = last;
    last = sig;
    if (prev != null && prev !== sig) invalidatePlanDependents(client);
  });
}
