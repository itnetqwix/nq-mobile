import type { ContinuePromptKind, StorageAutopay, StorageContinuePrompt } from "../home/api/homeApi";
import type { PlanHandoffTarget } from "./planHandoff";
import { promptUnchanged } from "./planPromptCopy";

/** Which web page does this prompt lead to? `null`: no web step (cancelled-but-active keeps in-app "Keep my plan"). */
export function handoffTargetFor(kind: ContinuePromptKind, canResume: boolean): PlanHandoffTarget | null {
  switch (kind) {
    case "payment_failed":
      return "billing";
    case "ending":
      return canResume ? null : "renew";
    case "autopay_failed":
    case "ended":
      return "renew";
    case "renews_soon":
      return "autopay";
  }
}

/**
 * How the continue sheet offers auto-renew on a wallet plan. Turning it ON authorises future
 * charges, so without in-app purchase it happens on the website (`web`) or not at all (`null`).
 * Turning it OFF is not a purchase and stays in the app (`switch`) on every platform.
 */
export function autopayControlFor(
  kind: ContinuePromptKind,
  autopay: Pick<StorageAutopay, "enabled" | "method" | "canToggle"> | null | undefined,
  env: { canPurchase: boolean; canHandOff: boolean }
): "switch" | "web" | null {
  if (kind !== "ending" && kind !== "autopay_failed") return null;
  if (!autopay?.canToggle || autopay.method !== "wallet") return null;
  if (autopay.enabled || env.canPurchase) return "switch";
  return env.canHandOff ? "web" : null;
}

export type WaitPromptId = Pick<StorageContinuePrompt, "kind" | "periodKey" | "autopay">;

/**
 * After the web page opened: `waiting` until the user is back, `slow` when the plan still looks
 * the same after a refetch (payment or change not visible yet).
 */
export type WaitState =
  | { phase: "idle"; target: null; baseline: null }
  | {
      phase: "waiting" | "slow";
      target: PlanHandoffTarget;
      baseline: WaitPromptId;
      /** `false`: the page was opened only to look, so an unchanged plan on return is not "slow". */
      expectsChange?: boolean;
    };

export const IDLE_WAIT: WaitState = { phase: "idle", target: null, baseline: null };

export type WaitEvent =
  | { type: "opened"; target: PlanHandoffTarget; prompt: WaitPromptId; expectsChange?: boolean }
  | { type: "returned"; current: WaitPromptId | null | undefined }
  | { type: "cancel" }
  | { type: "promptChanged" };

export function waitReducer(state: WaitState, event: WaitEvent): WaitState {
  switch (event.type) {
    case "opened":
      return { phase: "waiting", target: event.target, baseline: event.prompt, expectsChange: event.expectsChange };
    case "returned": {
      if (state.phase === "idle") return state;
      if (state.expectsChange === false) return IDLE_WAIT;
      const { baseline, target } = state;
      const same =
        promptUnchanged(baseline, event.current) &&
        // Turning auto-renew on/off keeps the same prompt: its own flag is the proof it landed.
        (target !== "autopay" || event.current?.autopay === baseline.autopay);
      return same ? { phase: "slow", target, baseline } : IDLE_WAIT;
    }
    case "cancel":
    case "promptChanged":
      return IDLE_WAIT;
  }
}

/** Copy keys for the wait states. Auto-renew changes involve no payment, so they get neutral wording. */
export function waitCopyKeys(phase: "waiting" | "slow", target: PlanHandoffTarget): { title: string; body: string } {
  const autopay = target === "autopay";
  if (phase === "waiting") {
    return {
      title: autopay ? "plans.continue.waitingAutopay.title" : "plans.continue.waiting.title",
      body: autopay ? "plans.continue.waitingAutopay.body" : "plans.continue.waiting.body",
    };
  }
  return autopay
    ? { title: "plans.continue.slowAutopay.title", body: "plans.continue.slowAutopay.body" }
    : { title: "plans.continue.slow.title", body: "plans.continue.slow.body" };
}
