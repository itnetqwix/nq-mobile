import type { ReviewStatus } from "../verificationApi";

/** Translation keys for the held-back expert's Home, by where the application stands. */
export function expertApplicationCopy(
  reviewStatus: ReviewStatus | string | null,
  awaitingSubmission = false
): { status: string; hint: string; footer: string } {
  const footer = "softGate.lockedUntilConfirmed";
  if (reviewStatus === "rejected") {
    return {
      status: "softGate.applicationRejected",
      hint: "softGate.applicationRejectedHint",
      footer: "softGate.lockedAfterRejection",
    };
  }
  if (awaitingSubmission) {
    return { status: "softGate.verificationNeeded", hint: "softGate.verificationNeededHint", footer };
  }
  if (reviewStatus === "feedback") {
    return { status: "softGate.updatesRequested", hint: "softGate.updatesRequestedHint", footer };
  }
  return { status: "softGate.reviewInProgress", hint: "softGate.applicationSubmittedLockerHint", footer };
}

/** A grace-period expert who has not sent anything in yet, so nobody is reviewing it. */
export function isAwaitingSubmission(
  status: { in_grace_period?: boolean; submitted_for_review_at?: string; status?: string } | null
): boolean {
  return !!status?.in_grace_period && !status.submitted_for_review_at && status.status !== "rejected";
}
