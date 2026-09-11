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

/** QA #25: initiator cannot skip to post-call until the wait timeout, and never when partner chose Stay. */
export function canInitiatorSkipWaiting(args: {
  awaitingPartnerTimedOut: boolean;
  partnerStayedAfterDeparture: boolean;
}): boolean {
  if (args.partnerStayedAfterDeparture) return false;
  return args.awaitingPartnerTimedOut;
}

export function shouldConfirmExtensionDismiss(phase: string): boolean {
  return (
    phase === "awaiting_trainer" ||
    phase === "awaiting_payment" ||
    phase === "paying"
  );
}
