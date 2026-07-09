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
