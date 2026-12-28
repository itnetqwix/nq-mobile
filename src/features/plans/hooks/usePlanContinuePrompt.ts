import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { canHandOffPlanToWeb, canPurchaseLockerPlans } from "../../../config/storePolicy";
import { track } from "../../../lib/analytics";
import { queryKeys } from "../../../lib/queryKeys";
import { navigationRef } from "../../../navigation/navigationRef";
import { useAuth } from "../../auth/context/AuthContext";
import { useActiveCallLesson } from "../../calling/callRejoinStore";
import { fetchStorageInfo, type StorageContinuePrompt } from "../../home/api/homeApi";
import {
  decideContinuePrompt,
  EMPTY_CONTINUE_STATE,
  markContinueShown,
  markContinueSnoozed,
  type ContinueState,
  type ContinueVariant,
} from "../continuePolicy";
import { loadContinueState, saveContinueState } from "../continueState";
import { usePlanSheet } from "../PlanSheetContext";

/** Wait a moment after the app settles so the sheet never fights the boot / navigation animation. */
const SETTLE_MS = 2500;
/** Routes where an account notice would be an interruption, not help. */
const QUIET_ROUTES = new Set(["Meeting", "Auth"]);

function useCurrentRouteName(): string | undefined {
  const [name, setName] = useState<string | undefined>(() =>
    navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined
  );
  useEffect(() => {
    const read = () => setName(navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined);
    read();
    try {
      return navigationRef.addListener("state", read);
    } catch {
      return undefined;
    }
  }, []);
  return name;
}

/**
 * "Continue your plan" sheet driver. The SERVER says whether the user is in a renewal moment;
 * this decides when this device may interrupt: once a day per kind, snooze 24h, three per billing
 * period, never in a lesson, never over checkout, never on a screen the user can't act on.
 */
export function usePlanContinuePrompt() {
  const { user, status } = useAuth();
  const queryClient = useQueryClient();
  const { isOpen: planSheetOpen } = usePlanSheet();
  const liveLesson = !!useActiveCallLesson();
  const routeName = useCurrentRouteName();
  const userId = user && (user as { _id?: unknown })._id ? String((user as { _id?: unknown })._id) : null;
  const signedIn = status === "signedIn" && !!userId;
  // Android can hand off to the web billing page even when in-app checkout is off; iOS stays informational.
  const sellable = canPurchaseLockerPlans() || canHandOffPlanToWeb(Platform.OS);

  const info = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
    enabled: signedIn,
  }).data;
  const memoryKey = ["plans", "continueState", userId] as const;
  const memory = useQuery({
    queryKey: memoryKey,
    queryFn: () => loadContinueState(userId as string),
    staleTime: Infinity,
    enabled: signedIn,
  }).data;

  // Coming back to the app is when "your plan ends soon" matters; refresh the server's verdict.
  useEffect(() => {
    if (!signedIn) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    });
    return () => sub.remove();
  }, [signedIn, queryClient]);

  const quietRoute = !routeName || QUIET_ROUTES.has(routeName);
  const gate = decideContinuePrompt({
    prompt: info?.continuePrompt,
    state: memory ?? EMPTY_CONTINUE_STATE,
    now: Date.now(),
    signedIn: signedIn && !!memory,
    platformCanSell: sellable,
    inLiveLesson: liveLesson,
    busy: planSheetOpen || quietRoute,
  });

  const [shown, setShown] = useState<{ variant: ContinueVariant; prompt: StorageContinuePrompt } | null>(null);
  const gateRef = useRef(gate);
  gateRef.current = gate;

  const persist = useCallback(
    (next: ContinueState, activeKey: string | null) => {
      queryClient.setQueryData<ContinueState>(memoryKey, next);
      if (userId) void saveContinueState(userId, next, activeKey);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, userId]
  );

  // Show once the gate has been open for a beat. Re-checked at fire time so a fast state change wins.
  useEffect(() => {
    if (shown || !gate) return;
    const timer = setTimeout(() => {
      const g = gateRef.current;
      if (!g) return;
      setShown(g);
      const now = Date.now();
      persist(markContinueShown(queryClient.getQueryData<ContinueState>(memoryKey) ?? EMPTY_CONTINUE_STATE, g.prompt, now), g.prompt.periodKey);
      track("plan_continue_shown", { props: { kind: g.prompt.kind, variant: g.variant, daysLeft: g.prompt.daysLeft } });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, gate?.prompt.kind, gate?.prompt.periodKey, gate?.variant]);

  // Drop a prompt the moment it no longer applies (payment fixed, plan renewed, signed out).
  const current = info?.continuePrompt;
  const stale =
    !!shown &&
    (!signedIn || !current || current.kind !== shown.prompt.kind || current.periodKey !== shown.prompt.periodKey);
  useEffect(() => {
    if (stale) setShown(null);
  }, [stale]);

  const visible = shown && !stale && !liveLesson && !planSheetOpen ? shown : null;

  const snooze = useCallback(() => {
    if (!shown) return;
    persist(
      markContinueSnoozed(queryClient.getQueryData<ContinueState>(memoryKey) ?? EMPTY_CONTINUE_STATE, shown.prompt, Date.now()),
      shown.prompt.periodKey
    );
    track("plan_continue_dismissed", { props: { kind: shown.prompt.kind } });
    setShown(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, persist, queryClient]);

  /** Close after the user acted (or acknowledged). Counted as shown; no extra snooze. */
  const finish = useCallback(
    (action: string) => {
      if (shown) track("plan_continue_clicked", { props: { kind: shown.prompt.kind, action } });
      setShown(null);
    },
    [shown]
  );

  return { visible, info, snooze, finish };
}
