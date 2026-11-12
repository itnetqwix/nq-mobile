import { AccountType } from "../../constants/accountType";
import { computeProfileCompletion } from "../../features/onboarding/profileCompletion";

export type TrainerBookabilityReason =
  | "not_confirmed"
  | "missing_about"
  | "missing_hourly_rate"
  | "missing_availability"
  | "missing_wallet_pin";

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
  missing_wallet_pin: "Wallet PIN not set",
};

const GO_ONLINE_LABELS: Record<TrainerBookabilityReason, string> = {
  not_confirmed: "Wait for NetQwix to confirm your profile",
  missing_about: "Add your About / bio in Settings",
  missing_hourly_rate: "Set your hourly rate",
  missing_availability: "Publish weekly availability in Schedule",
  missing_wallet_pin: "Set your wallet PIN in Wallet → Security",
};

export type TrainerBookabilityOptions = {
  walletPinSet?: boolean;
  /** Default true (scheduled). Instant / go-online pass false. */
  requireAvailability?: boolean;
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

/** Listings stamp this so clients don't guess from stripped extraInfo. */
export function listingHasPublishedAvailability(
  user: Record<string, unknown> | null | undefined
): boolean | undefined {
  if (!user) return undefined;
  if (user.has_published_availability === true) return true;
  if (user.has_published_availability === false) return false;
  return undefined;
}

function hasAvailabilityForScheduled(
  user: Record<string, unknown>,
  fromProfileFields: boolean
): boolean {
  const stamped = listingHasPublishedAvailability(user);
  if (stamped === true) return true;
  if (stamped === false) return false;
  return fromProfileFields;
}

/** Public listings omit PIN until the API stamps `wallet_pin_set`. */
export function listingWalletPinSet(
  user: Record<string, unknown> | null | undefined,
  options?: { walletPinSet?: boolean }
): boolean | undefined {
  if (options?.walletPinSet === true) return true;
  if (options?.walletPinSet === false) return false;
  if (!user) return undefined;
  if (user.wallet_pin_set === true || user.walletPinSet === true) return true;
  if (user.wallet_pin_set === false || user.walletPinSet === false) return false;
  return undefined;
}

/**
 * Client-side mirror of backend `getTrainerBookability`.
 * Advisory only — server still enforces.
 * Scheduled booking requires weekly availability; instant / go-online pass
 * `{ requireAvailability: false }`.
 */
export function getTrainerBookability(
  user: Record<string, unknown> | null | undefined,
  options?: TrainerBookabilityOptions
): TrainerBookabilityResult {
  const reasons: TrainerBookabilityReason[] = [];
  const requireAvailability = options?.requireAvailability !== false;
  if (!user) {
    return {
      ok: false,
      reasons: ["not_confirmed"],
      message: REASON_LABELS.not_confirmed,
      code: "TRAINER_NOT_BOOKABLE",
    };
  }

  if (!isConfirmedTrainer(user)) reasons.push("not_confirmed");

  const completion = computeProfileCompletion(user, AccountType.TRAINER, {
    walletPinSet: options?.walletPinSet,
  });
  const byId = Object.fromEntries(completion.steps.map((s) => [s.id, s.done]));
  if (!byId.bio) reasons.push("missing_about");
  if (!byId.hourly_rate) reasons.push("missing_hourly_rate");
  if (requireAvailability && !hasAvailabilityForScheduled(user, !!byId.availability)) {
    reasons.push("missing_availability");
  }
  if (listingWalletPinSet(user, options) === false) {
    reasons.push("missing_wallet_pin");
  }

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

/**
 * Trainee-facing bookability — never expose wallet-PIN setup details.
 * Prefer hiding unbookable experts from online lists instead.
 */
export function traineeBookabilityView(
  result: TrainerBookabilityResult
): TrainerBookabilityResult {
  const reasons = result.reasons.filter((r) => r !== "missing_wallet_pin");
  if (reasons.length === result.reasons.length) return result;
  if (reasons.length === 0) {
    return {
      ok: false,
      reasons: [],
      message: "This expert isn’t available right now.",
      code: "TRAINER_NOT_BOOKABLE",
    };
  }
  return {
    ok: false,
    reasons,
    message: reasons.map((r) => REASON_LABELS[r]).join(" · "),
    code: "TRAINER_NOT_BOOKABLE",
  };
}
