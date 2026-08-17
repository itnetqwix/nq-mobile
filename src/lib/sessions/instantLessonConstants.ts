/** Instant-lesson timing — keep in sync with `nq-backend` `config/instantLesson.ts`. */
export const INSTANT_ACCEPT_WINDOW_MS = 2 * 60 * 1000;
/** Post-accept window for both parties to enter the live room. */
export const INSTANT_JOIN_AFTER_ACCEPT_MS = 30 * 1000;
export const INSTANT_BUFFER_AFTER_SESSION_MS = 15 * 60 * 1000;

/** Same duration chips as scheduled live lessons. */
export const INSTANT_ALLOWED_DURATIONS = [15, 30, 45, 60, 90] as const;
export type InstantAllowedDuration = (typeof INSTANT_ALLOWED_DURATIONS)[number];

export const INSTANT_PHASE = {
  PENDING_ACCEPT: "pending_accept",
  PENDING_JOIN: "pending_join",
  ACTIVE: "active",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
} as const;
