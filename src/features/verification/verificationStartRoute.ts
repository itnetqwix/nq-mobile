import type { OnboardingStatus } from "./verificationApi";

export type VerificationStep = "Contact" | "Profile" | "Pending";

/** First wizard screen for where the server says this expert is. */
export function verificationStartRoute(
  s: Pick<OnboardingStatus, "step" | "contact_substep" | "in_grace_period" | "submitted_for_review_at">
): VerificationStep {
  const { step, contact_substep: contactSubstep } = s;
  // In the grace period the server reports "completed" although nothing has been submitted.
  if (s.in_grace_period && !s.submitted_for_review_at) {
    return contactSubstep === "complete" ? "Profile" : "Contact";
  }
  if (contactSubstep === "complete" || step === "contact_verified") {
    if (step === "under_review" || step === "completed") return "Pending";
    return "Profile";
  }
  if (step === "account_created" || contactSubstep === "email" || contactSubstep === "phone") {
    return "Contact";
  }
  if (step === "profile_face_complete") return "Profile";
  return "Pending";
}
