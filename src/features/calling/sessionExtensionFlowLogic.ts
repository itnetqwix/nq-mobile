/** Pure session-extension state machine helpers. */

export type ExtensionRequestStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "paid"
  | "cancelled"
  | "expired";

export type ExtensionPhase =
  | "idle"
  | "requesting"
  | "awaiting_trainer"
  | "awaiting_payment"
  | "paying"
  | "applied"
  | "rejected"
  | "cancelled"
  | "expired"
  | "error";

export type ExtensionRequestLike = {
  requestId: string;
  status: ExtensionRequestStatus;
  minutes?: number;
  amount?: number;
};

export function phaseFromExtensionStatus(
  status: ExtensionRequestStatus,
  opts?: { paying?: boolean }
): ExtensionPhase {
  switch (status) {
    case "pending":
      return "awaiting_trainer";
    case "accepted":
      return opts?.paying ? "paying" : "awaiting_payment";
    case "paid":
      return "applied";
    case "rejected":
      return "rejected";
    case "cancelled":
      return "cancelled";
    case "expired":
      return "expired";
    default:
      return "idle";
  }
}

export function stripeCancelExtensionMessage(): string {
  return "Payment cancelled. Session stays paused until you pay or cancel the extension request.";
}

export function extensionDismissPrompt(phase: ExtensionPhase): {
  title: string;
  body: string;
} | null {
  if (phase === "awaiting_payment" || phase === "paying") {
    return {
      title: "Cancel extension?",
      body: "The lesson timer is paused for 60 seconds while you pay. Cancel to resume the timer, or pay to add more time.",
    };
  }
  if (phase === "awaiting_trainer") {
    return {
      title: "Cancel extension?",
      body: "Closing now will cancel your request. Lesson time keeps running until your Expert accepts.",
    };
  }
  return null;
}

export function isTerminalExtensionPhase(phase: ExtensionPhase): boolean {
  return (
    phase === "applied" ||
    phase === "rejected" ||
    phase === "cancelled" ||
    phase === "expired" ||
    phase === "error"
  );
}

export function shouldRehydrateExtensionFromSync(args: {
  pendingRequestId: string | null;
  currentPhase: ExtensionPhase;
  syncRequestId: string;
}): boolean {
  return shouldApplyPendingExtensionSync({
    ...args,
    dismissedRequestIds: new Set(),
  });
}

/** Whether LESSON_STATE_SYNC should overwrite local extension UI state. */
export function shouldApplyPendingExtensionSync(args: {
  pendingRequestId: string | null;
  currentPhase: ExtensionPhase;
  syncRequestId: string;
  dismissedRequestIds: ReadonlySet<string>;
}): boolean {
  if (!args.syncRequestId) return false;
  if (args.dismissedRequestIds.has(args.syncRequestId)) return false;
  if (args.pendingRequestId && args.pendingRequestId !== args.syncRequestId) {
    return false;
  }
  if (args.currentPhase === "applied") return false;
  return (
    args.currentPhase === "idle" ||
    args.currentPhase === "awaiting_trainer" ||
    args.currentPhase === "awaiting_payment" ||
    args.currentPhase === "paying"
  );
}

/**
 * User-facing copy for the reason codes the server puts on REJECTED / CANCELLED /
 * EXPIRED events. Raw codes (`payment_window_elapsed`) must never reach the UI.
 */
function reasonCopyTable(expert: string): Record<string, string> {
  return {
    trainer_rejected: `${expert} declined the extension.`,
    trainer_offline_timeout: `${expert} didn't respond in time.`,
    expired_before_trainer_response: `${expert} didn't respond in time.`,
    payment_window_elapsed: "The payment window ran out, so the extension was cancelled.",
    reconcile_expired: "This extension request expired.",
    session_ended: "The lesson ended before the extension could be completed.",
    user_cancelled: "Extension request cancelled.",
    next_booking_conflict: `${expert} has another lesson right after this one.`,
    schedule_unavailable: `${expert} isn't available for that extra time.`,
  };
}

/** A server code looks like `snake_case` (optionally `code:detail`); a sentence does not. */
const LOOKS_LIKE_CODE = /^[a-z0-9]+(?:_[a-z0-9]+)*(?::.*)?$/;

export function extensionReasonCopy(
  reason: string | null | undefined,
  fallback: string,
  expertLabel = "Your Expert"
): string {
  const raw = String(reason ?? "").trim();
  if (!raw) return fallback;
  const table = reasonCopyTable(expertLabel);
  const known = table[raw] ?? table[raw.split(":")[0]];
  if (known) return known;
  // Unknown code: show the generic message. A readable sentence passes through.
  return LOOKS_LIKE_CODE.test(raw) ? fallback : raw;
}

/** What to tell the user when the cancel request itself failed (the server row is still live). */
export function extensionCancelFailureMessage(err: unknown): string {
  const e = err as { response?: { data?: { error?: unknown; message?: unknown } } } | null;
  if (!e?.response) {
    return "No connection — we couldn't cancel the request. Check your connection and try again.";
  }
  const serverMsg = e.response.data?.error ?? e.response.data?.message;
  return serverMsg ? String(serverMsg) : "Couldn't cancel the extension. Try again.";
}
