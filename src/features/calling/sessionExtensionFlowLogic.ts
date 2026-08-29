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
