import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import type { StoragePlanInfo } from "../../home/api/homeApi";
import { IDLE_WAIT, waitReducer, type WaitPromptId } from "../handoffFlow";
import { openPlanOnWeb, PlanHandoffError, type PlanHandoffTarget } from "../planHandoff";

/**
 * Opens a plan page on the website and waits for the user to come back: shared by the continue
 * sheet and the Settings plan card. On return it refetches the plan and compares `readId` with
 * the id given at the tap (`waitReducer`). `resetKey`: a new value means the plan moved on, so
 * the wait is forgotten.
 */
export function usePlanWebHandoff(
  readId: (info: StoragePlanInfo | undefined) => WaitPromptId | null | undefined,
  resetKey: string | null
) {
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [waitState, dispatch] = useReducer(waitReducer, IDLE_WAIT);
  /** Ref, not state: two fast taps must not mint two one-time links. */
  const minting = useRef(false);

  const checkAfterReturn = async () => {
    if (waitState.phase === "idle") return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    dispatch({ type: "returned", current: readId(queryClient.getQueryData<StoragePlanInfo>(queryKeys.storage.info)) });
  };
  const checkRef = useRef(checkAfterReturn);
  checkRef.current = checkAfterReturn;

  useEffect(() => {
    dispatch({ type: "promptChanged" });
  }, [resetKey]);

  // Coming back from the browser: refetch the plan and see whether the change landed.
  const waiting = waitState.phase === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void checkRef.current();
    });
    return () => sub.remove();
  }, [waiting]);

  /** Mint the one-time link at the tap and open it at once. Any failure: friendly retry, nothing opens. */
  const goToWeb = async (target: PlanHandoffTarget, id: WaitPromptId, opts: { onOpened?: () => void; expectsChange?: boolean } = {}) => {
    if (minting.current) return;
    minting.current = true;
    setBusy(true);
    try {
      await openPlanOnWeb(target);
      opts.onOpened?.();
      dispatch({ type: "opened", target, prompt: id, expectsChange: opts.expectsChange });
    } catch (e) {
      haptics.error();
      Alert.alert(
        "",
        t(e instanceof PlanHandoffError && e.code === "unavailable" ? "plans.continue.handoffUnavailable" : "plans.continue.handoffError")
      );
    } finally {
      minting.current = false;
      setBusy(false);
    }
  };

  return { busy, waitState, goToWeb, checkAfterReturn, cancelWait: () => dispatch({ type: "cancel" }) };
}
