import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { queryKeys } from "../../../lib/queryKeys";
import {
  isNudgeSnoozed,
  planNudgeVariant,
  surfaceAllows,
  type PlanNudgeSurface,
  type PlanNudgeVariant,
} from "../planNudge";

const DISMISS_KEY = (surface: PlanNudgeSurface) => `plan-nudge-dismissed:${surface}`;

/** Storage usage + whether a nudge should show on this surface right now. */
export function usePlanNudge(surface: PlanNudgeSurface, opts?: { blocked?: boolean }) {
  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
  });
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(DISMISS_KEY(surface))
      .then((v) => {
        if (alive && v) setDismissedAt(Number(v) || null);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [surface]);

  const info = q.data;
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;

  let variant: PlanNudgeVariant | null = null;
  // Nudges only exist to sell/fix a plan; none on iOS (Guideline 3.1.1).
  if (info && loaded && canPurchaseLockerPlans()) {
    variant = planNudgeVariant({
      pct,
      planId: info.planId,
      billingStatus: info.billingStatus,
      blocked: opts?.blocked,
    });
    if (variant && (!surfaceAllows(surface, variant) || isNudgeSnoozed(variant, dismissedAt))) {
      variant = null;
    }
  }

  const dismiss = useCallback(() => {
    const now = Date.now();
    setDismissedAt(now);
    void AsyncStorage.setItem(DISMISS_KEY(surface), String(now)).catch(() => {});
  }, [surface]);

  return { info, pct, used, quota, variant, dismiss, isLoading: q.isLoading };
}
