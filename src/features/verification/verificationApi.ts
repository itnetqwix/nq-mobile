import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";

export type ReviewStatus = "under_review" | "feedback" | "confirmed" | "rejected";

export type OnboardingStatus = {
  required: boolean;
  step: string | null;
  status: string;
  review_status?: ReviewStatus | null;
  soft_gate?: boolean;
  feedback_message?: string;
  feedback_requested_at?: string | null;
  trainer_resubmitted_at?: string | null;
  payouts_ready?: boolean;
  email_verified: boolean;
  phone_verified: boolean;
  email_masked?: string | null;
  phone_masked?: string | null;
  contact_substep?: "email" | "phone" | "complete";
  in_grace_period?: boolean;
  /** Payment paths answer 403. Can be true while `soft_gate` is false; absent on older servers. */
  money_blocked?: boolean;
  grace_days_remaining?: number;
  grace_deadline?: string;
  rejection_reason?: string;
  submitted_for_review_at?: string;
};

export async function getVerificationStatus(): Promise<OnboardingStatus> {
  const res = await apiClient.get(API_ROUTES.verification.status);
  return res.data?.data ?? res.data;
}

export async function sendVerificationOtp(channel: "email" | "sms") {
  const res = await apiClient.post(API_ROUTES.verification.otpSend, { channel });
  return res.data?.data ?? res.data;
}

export async function verifyVerificationOtp(channel: "email" | "sms", code: string) {
  const res = await apiClient.post(API_ROUTES.verification.otpVerify, { channel, code });
  return res.data?.data ?? res.data;
}

export async function updateVerificationProfile(body: Record<string, unknown>) {
  const res = await apiClient.put(API_ROUTES.verification.profile, body);
  return res.data?.data ?? res.data;
}

export async function notifyAdminResubmit() {
  const res = await apiClient.post(API_ROUTES.verification.notifyResubmit);
  return res.data?.data ?? res.data;
}

export async function createFaceLivenessSession() {
  const res = await apiClient.post(API_ROUTES.verification.faceSession);
  return res.data?.data ?? res.data;
}

export async function completeFaceLiveness(sessionId?: string) {
  const res = await apiClient.post(API_ROUTES.verification.faceComplete, { sessionId });
  return res.data?.data ?? res.data;
}

/** Hard wizard only — soft-gate trainers use Locker + Settings. */
export function needsTrainerOnboarding(
  user: {
    account_type?: string;
    status?: string;
    trainer_verification?: Record<string, unknown>;
    onboarding?: { required?: boolean; soft_gate?: boolean } | null;
  } | null
): boolean {
  if (!user || user.account_type !== "Trainer") return false;

  const onboarding = user.onboarding ?? undefined;
  if (typeof onboarding?.required === "boolean") return onboarding.required;

  const tv = (user.trainer_verification || {}) as Record<string, unknown>;
  const grace = tv.grace_deadline ? new Date(String(tv.grace_deadline)) : null;
  if (grace && Date.now() < grace.getTime()) return false;

  const step = String(tv.onboarding_step || "account_created");
  if (
    step === "under_review" ||
    step === "feedback" ||
    step === "completed" ||
    step === "contact_verified" ||
    step === "profile_face_complete"
  ) {
    return false;
  }

  const submitted = Boolean(tv.submitted_for_review_at);
  if (user.status === "approved" && !submitted && step === "account_created") {
    return false;
  }

  return step === "account_created";
}

export function isTrainerSoftGateFromStatus(s: OnboardingStatus | null | undefined): boolean {
  if (!s) return false;
  if (s.soft_gate) return true;
  if (s.review_status === "under_review" || s.review_status === "feedback") return true;
  if (s.status === "rejected") return true;
  return false;
}

/**
 * Sessions, Chats and Capture only. An applied Expert in the grace period is still soft-gated
 * (no booking, no going online), but the server already lets them use these three.
 */
export function locksTrainerTabs(s: OnboardingStatus | null | undefined): boolean {
  if (!isTrainerSoftGateFromStatus(s)) return false;
  return s?.soft_gate === true || s?.status === "rejected" || !s?.in_grace_period;
}
