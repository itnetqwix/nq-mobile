/**
 * Public API of booking-core: logic and UI shared by the instant and scheduled booking wizards.
 * Other features import from here, never from instant-lesson internals.
 */
export { useBookingPromo, type BookingType, type PromoResult } from "./hooks/useBookingPromo";
export { useBookingClips } from "./hooks/useBookingClips";
export { useBookingPayment, type PaymentCompletePayload } from "./hooks/useBookingPayment";
export { WizardHeader } from "./components/WizardHeader";
export { WizardStepClips } from "./components/WizardStepClips";
export { WizardStepPayment } from "./components/WizardStepPayment";
export { AttachedClipsRow } from "./components/ReviewClipChip";
export {
  addTraineeClipsToBookedSession,
  type ClipRow,
} from "../instant-lesson/instantLessonClipsApi";
export { parseInstantBookingMeta } from "../instant-lesson/booking-wizard/parseInstantBookingLessonId";
