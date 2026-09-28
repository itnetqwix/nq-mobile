import type { WizardStep } from "./types";
import { INSTANT_ALLOWED_DURATIONS } from "../../../lib/sessions/instantLessonConstants";

/** Instant lessons: same chips as scheduled (15–90). */
export const INSTANT_LESSON_DURATIONS = INSTANT_ALLOWED_DURATIONS.map(
  (minutes) => ({ label: `${minutes} min`, minutes })
);

export const MAX_CLIPS = 2;

export const WIZARD_STEPS: readonly WizardStep[] = ["duration", "clips", "confirm", "payment"];

export function wizardStepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
}

/** Web InstantLessonFormModal CTA copy — shared by instant + scheduled booking steps. */
export const CLIP_LIMIT_MESSAGE = `You can attach up to ${MAX_CLIPS} videos.`;

export function clipsContinueLabel(count: number): string {
  if (count === 0) return "Continue without videos";
  return `Continue with ${count} video${count === 1 ? "" : "s"}`;
}

export function reviewContinueLabel(chargeTotal: number, isFree: boolean): string {
  return isFree ? "Send free request" : `Continue to payment · $${chargeTotal.toFixed(2)}`;
}
