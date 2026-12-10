import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking } from "react-native";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { navigateToStoragePlan } from "../../../navigation/navigationRef";
import { queryKeys } from "../../../lib/queryKeys";
import { useAuth } from "../../auth/context/AuthContext";
import { useActiveCallLesson } from "../../calling/callRejoinStore";
import { createStoragePortalSession, fetchStorageInfo, resumeStoragePlan } from "../../home/api/homeApi";
import { usePlanSheet } from "../PlanSheetContext";
import {
  decideUpgradeNudge,
  type NudgeState,
  type UpgradeDecision,
  type UpgradeNudgeInput,
  type UpgradeTrigger,
} from "../upgradeNudge";
import { claimNonUrgentSlot, firstReportThisSession, releaseNonUrgentSlot } from "../nudgeSlot";
import { loadNudgeState, recordClicked, recordDismissed, recordShown } from "../upgradeNudgeState";
import { useScreenFocused } from "./useScreenFocused";

const DAY = 24 * 60 * 60 * 1000;
const NO_LIMITS: NudgeState = { lastShownAt: null, dismissedAt: {} };

type Opts = {
  surface: string;
  /** Set right after an upload was rejected for lack of space (enables `uploadBlocked`). */
  blocked?: boolean;
};

type CachedNudge = { state: NudgeState; firstSeenAt: number };

/**
 * Evaluates `triggers` in priority order and returns the first allowed upgrade prompt.
 * Silent for guests, on iOS, in a live lesson, and on screens the user is not looking at.
 * The shown prompt is sticky (showing it must not cap itself away) but is dropped the
 * moment the account no longer qualifies (e.g. they just upgraded).
 */
export function useUpgradeNudge(triggers: UpgradeTrigger[], opts: Opts) {
  const { user, status } = useAuth();
  const queryClient = useQueryClient();
  const { openPlans } = usePlanSheet();
  const focused = useScreenFocused();
  const liveLesson = !!useActiveCallLesson();
  const userId = user && (user as { _id?: unknown })._id ? String((user as { _id?: unknown })._id) : null;
  const signedIn = status === "signedIn" && !!userId;
  const sellable = canPurchaseLockerPlans();
  const active = signedIn && sellable;

  const info = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
    enabled: active,
  }).data;
  const nudgeKey = ["plans", "nudgeState", userId] as const;
  const nudge = useQuery({
    queryKey: nudgeKey,
    queryFn: () => loadNudgeState(userId as string),
    staleTime: 5 * 60_000,
    enabled: active,
  }).data;

  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;

  const createdAt = Date.parse(String((user as { createdAt?: unknown } | null)?.createdAt ?? ""));
  const accountSince = Number.isFinite(createdAt) ? createdAt : nudge?.firstSeenAt ?? Date.now();

  // Period fields are cleared when a plan lapses, so the server's `lapsedAt` is the only reliable signal.
  const lapsedAtMs = info?.lapsedAt ? Date.parse(info.lapsedAt) : NaN;
  const lapsed = info?.planId === "free" && Number.isFinite(lapsedAtMs) && lapsedAtMs <= Date.now();
  const willEnd = info?.continuePrompt?.kind === "ending";

  /** Decision for one trigger; `limits=false` asks "does the account qualify at all" (ignores caps). */
  const evaluate = useCallback(
    (trigger: UpgradeTrigger, limits: boolean): UpgradeDecision | null => {
      if (!info || !nudge) return null;
      if (trigger === "uploadBlocked" && !opts.blocked) return null;
      const now = Date.now();
      const input: UpgradeNudgeInput = {
        trigger,
        now,
        state: limits ? nudge.state : NO_LIMITS,
        platformCanSell: sellable,
        // A live lesson only hides a prompt; it must not disqualify (and so burn) one already shown.
        inLiveLesson: limits ? liveLesson : false,
        accountAgeDays: limits ? Math.floor((now - accountSince) / DAY) : 9999,
        planId: info.planId,
        pct,
        recordingEnabled: info.recordingEnabled,
        billingStatus: info.billingStatus ?? null,
        cancelAtPeriodEnd: !!info.cancelAtPeriodEnd,
        willEnd,
        daysSinceLapse: lapsed ? Math.floor((now - lapsedAtMs) / DAY) : null,
      };
      return decideUpgradeNudge(input);
    },
    [info, nudge, opts.blocked, sellable, liveLesson, accountSince, pct, lapsed, lapsedAtMs, willEnd]
  );

  const triggersKey = triggers.join(",");
  const live = useMemo(() => {
    if (!active) return null;
    for (const t of triggers) {
      const d = evaluate(t, true);
      if (d) return d;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, evaluate, triggersKey]);

  const ownerId = useRef<symbol>(Symbol("upgradeNudge"));
  const [shown, setShown] = useState<UpgradeDecision | null>(null);

  const release = useCallback(() => releaseNonUrgentSlot(ownerId.current), []);
  useEffect(() => release, [release]);

  // Claim the single non-urgent slot, but only while the user can actually see this screen.
  useEffect(() => {
    if (shown || !live || !focused) return;
    if (!live.urgent && !claimNonUrgentSlot(ownerId.current)) return;
    setShown(live);
  }, [shown, live, focused]);

  // Drop a stale prompt (user upgraded, payment fixed, signed out…) and free the slot.
  const stillQualifies = shown ? active && evaluate(shown.trigger, false) !== null : false;
  useEffect(() => {
    if (shown && !stillQualifies) {
      setShown(null);
      release();
    }
  }, [shown, stillQualifies, release]);

  const visible = shown && stillQualifies && focused && !liveLesson ? shown : null;

  // Report "shown" once the card is really on screen — and remember it so the cap holds
  // across remounts, other screens and (via the server) other devices.
  useEffect(() => {
    if (!visible || !userId) return;
    const key = `${userId}:${visible.trigger}:${opts.surface}`;
    if (!firstReportThisSession(key)) return;
    const now = Date.now();
    void recordShown(userId, visible, { surface: opts.surface, planId: info?.planId }, now);
    if (!visible.urgent) {
      queryClient.setQueryData<CachedNudge>(nudgeKey, (old) =>
        old ? { ...old, state: { ...old.state, lastShownAt: now } } : old
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, userId, opts.surface, info?.planId]);

  const dismiss = useCallback(() => {
    if (!shown || !userId) return;
    const now = Date.now();
    void recordDismissed(userId, shown, { surface: opts.surface, planId: info?.planId }, now);
    queryClient.setQueryData<CachedNudge>(nudgeKey, (old) =>
      old
        ? { ...old, state: { ...old.state, dismissedAt: { ...old.state.dismissedAt, [shown.trigger]: now } } }
        : old
    );
    setShown(null);
    release();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, userId, opts.surface, info?.planId, queryClient, release]);

  /**
   * Each prompt does the thing it promises: a payment problem opens billing (or the plan screen),
   * "keep my plan" resumes directly, a prepaid plan opens the sheet in Renew mode.
   */
  const accept = useCallback(async () => {
    if (!shown) return;
    recordClicked(shown, { surface: opts.surface, planId: info?.planId });
    const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    try {
      if (shown.trigger === "pastDue") {
        if (info?.actions?.canManageBilling && canPurchaseLockerPlans()) {
          const { url } = await createStoragePortalSession();
          if (url) await Linking.openURL(url);
        } else {
          navigateToStoragePlan();
        }
        return;
      }
      if (shown.trigger === "endingSoon" && info?.actions?.canResume) {
        await resumeStoragePlan();
        await refresh();
        return;
      }
    } catch (e) {
      Alert.alert("", getApiErrorMessage(e));
      return;
    }
    openPlans(shown.reason, shown.suggestedPlanId);
  }, [shown, opts.surface, info?.planId, info?.actions, openPlans, queryClient]);

  return { decision: visible, info, pct, used, quota, dismiss, accept };
}
