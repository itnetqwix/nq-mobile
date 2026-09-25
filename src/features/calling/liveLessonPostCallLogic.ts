/** Pure gates for post-call + extension dismiss during live lessons. */

export function shouldDeferPostCallOnLessonEnd(args: {
  hasDeparturePrompt: boolean;
  waitingAfterDecline: boolean;
  timerStatus: string;
  awaitingPartnerEnd: boolean;
  postCallAlreadyStarted: boolean;
}): boolean {
  if (args.hasDeparturePrompt) return true;
  if (args.waitingAfterDecline && args.timerStatus !== "ended") return true;
  if (args.awaitingPartnerEnd && !args.postCallAlreadyStarted) return true;
  return false;
}

/**
 * Hide "Video Syncing…" / loading banners once the lesson timer is already
 * running (or ending / post-call owns the screen). Avoids perpetual Loading
 * while the clock ticks after backend LIVE / VIDEO_READY timeout.
 */
export function shouldSuppressReadinessBanner(args: {
  timerStatus: string;
  postCallFlowStarted: boolean;
  awaitingPartnerEnd: boolean;
  hasEndedNotice: boolean;
  ratingsOpen: boolean;
  wrapUpOpen: boolean;
  handoffOpen: boolean;
}): boolean {
  if (args.timerStatus === "ended") return true;
  if (args.timerStatus === "running" || args.timerStatus === "paused") return true;
  if (args.postCallFlowStarted) return true;
  if (args.awaitingPartnerEnd) return true;
  if (args.hasEndedNotice) return true;
  if (args.ratingsOpen || args.wrapUpOpen || args.handoffOpen) return true;
  return false;
}

/** Rejoin-blocked is lobby/rejoin-entry only — never mid-meeting post-call. */
export function shouldShowInMeetingRejoinBlocked(args: {
  joinCode: string | null | undefined;
  postCallFlowStarted: boolean;
  awaitingPartnerEnd: boolean;
  timerStatus: string;
}): boolean {
  if (args.joinCode !== "departure_rejoin_blocked") return false;
  if (args.postCallFlowStarted || args.awaitingPartnerEnd) return false;
  if (args.timerStatus === "ended") return false;
  return true;
}

/** Soft-wait after Confirm & End: Continue is available immediately (not a 12s mute). */
export const INITIATOR_SKIP_WAIT_MS = 0;

/** Cap leave API waits so Confirm never spins forever on bad networks. */
export const LEAVE_SESSION_API_TIMEOUT_MS = 10_000;

export async function withLeaveApiTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = LEAVE_SESSION_API_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              "Leave request timed out. Check your connection and try again."
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** QA #25: never skip when partner chose Stay; otherwise allow after wait timeout (0 = immediate). */
export function canInitiatorSkipWaiting(args: {
  awaitingPartnerTimedOut: boolean;
  partnerStayedAfterDeparture: boolean;
}): boolean {
  if (args.partnerStayedAfterDeparture) return false;
  return args.awaitingPartnerTimedOut;
}

/**
 * Android Modal race: closing EarlyEndReasonModal and opening RatingsModal in the
 * same tick can leave an invisible touch blocker. Defer post-call until the
 * reason sheet has torn down.
 */
export const LEAVE_REASON_POST_CALL_DEFER_MS = 80;

/** Schedule work after leave-reason Modal close. Returns a cancel fn. */
export function runAfterLeaveReasonModalClose(
  run: () => void,
  ms: number = LEAVE_REASON_POST_CALL_DEFER_MS
): () => void {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
}

export function shouldConfirmExtensionDismiss(phase: string): boolean {
  return (
    phase === "awaiting_trainer" ||
    phase === "awaiting_payment" ||
    phase === "paying"
  );
}
