import type { WizardStep } from "./types";
import { INSTANT_ALLOWED_DURATIONS } from "../../../lib/sessions/instantLessonConstants";

/** Instant lessons: same chips as scheduled (15–90). */
export const INSTANT_LESSON_DURATIONS = INSTANT_ALLOWED_DURATIONS.map(
  (minutes) => ({ label: `${minutes} min`, minutes })
);

export const MAX_CLIPS = 2;

export const WIZARD_STEPS: readonly WizardStep[] = ["duration", "clips", "payment", "confirm"];

export function wizardStepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
}
