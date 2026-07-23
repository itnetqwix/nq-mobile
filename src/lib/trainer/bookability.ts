import { AccountType } from "../../constants/accountType";
import { computeProfileCompletion } from "../../features/onboarding/profileCompletion";

export type TrainerBookabilityReason =
  | "not_confirmed"
  | "missing_about"
  | "missing_hourly_rate"
  | "missing_availability";

export type TrainerBookabilityResult = {
  ok: boolean;
  reasons: TrainerBookabilityReason[];
  message: string;
  code: "TRAINER_NOT_BOOKABLE";
};

const REASON_LABELS: Record<TrainerBookabilityReason, string> = {
  not_confirmed: "Account not confirmed yet",
  missing_about: "About / bio not set",
  missing_hourly_rate: "Hourly rate not set",
  missing_availability: "Availability not set",
};

const GO_ONLINE_LABELS: Record<TrainerBookabilityReason, string> = {
  not_confirmed: "Wait for NetQwix to confirm your profile",
  missing_about: "Add your About / bio in Settings",
  missing_hourly_rate: "Set your hourly rate",
  missing_availability: "Publish weekly availability in Schedule",
};

function isConfirmedTrainer(user: Record<string, unknown> | null | undefined): boolean {
  if (!user) return false;
  const status = String(user.status ?? "").toLowerCase();
  if (status === "approved") return true;
  const tv = user.trainer_verification;
  if (tv && typeof tv === "object") {
    const step = String((tv as { onboarding_step?: unknown }).onboarding_step ?? "");
    if (step === "completed") return true;
  }
  return false;
}

/**
 * Client-side mirror of backend `getTrainerBookability`.
 * Advisory only — server still enforces.
 */
export function getTrainerBookability(
  user: Record<string, unknown> | null | undefined
): TrainerBookabilityResult {
  const reasons: TrainerBookabilityReason[] = [];
  if (!user) {
    return {
      ok: false,
      reasons: ["not_confirmed"],
      message: REASON_LABELS.not_confirmed,
      code: "TRAINER_NOT_BOOKABLE",
    };
  }

  if (!isConfirmedTrainer(user)) reasons.push("not_confirmed");

  const completion = computeProfileCompletion(user, AccountType.TRAINER);
  const byId = Object.fromEntries(completion.steps.map((s) => [s.id, s.done]));
  if (!byId.bio) reasons.push("missing_about");
  if (!byId.hourly_rate) reasons.push("missing_hourly_rate");
  if (!byId.availability) reasons.push("missing_availability");

  return {
    ok: reasons.length === 0,
    reasons,
    message: reasons.map((r) => REASON_LABELS[r]).join(" · "),
    code: "TRAINER_NOT_BOOKABLE",
  };
}

export function trainerBookabilityChecklist(
  result: TrainerBookabilityResult
): { reason: TrainerBookabilityReason; label: string }[] {
  return result.reasons.map((reason) => ({
    reason,
    label: REASON_LABELS[reason],
  }));
}

export function trainerGoOnlineChecklist(
  result: TrainerBookabilityResult
): { reason: TrainerBookabilityReason; label: string }[] {
  return result.reasons.map((reason) => ({
    reason,
    label: GO_ONLINE_LABELS[reason],
  }));
}

export function formatTrainerGoOnlineMessage(
  result: TrainerBookabilityResult
): string {
  if (result.ok) return "";
  return result.reasons.map((r) => GO_ONLINE_LABELS[r]).join("\n");
}
