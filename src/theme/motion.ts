/**
 * Motion tokens
 * ─────────────────────────────────────────────────────────────────────────────
 * Durations + easings for Reanimated `withTiming`. Import Easing from
 * react-native-reanimated (worklets). RN `Animated.timing` must use
 * `Easing` from `react-native` — Reanimated bezier is an object, not a fn.
 *
 *   • fast    (120ms) — micro-interactions (button press, ripple).
 *   • base    (200ms) — modals open/close, list reorder.
 *   • slow    (320ms) — full-screen transitions, hero animations.
 */

import { Easing } from "react-native-reanimated";

export const durations = {
  fast: 120,
  base: 200,
  slow: 320,
} as const;

export const easings = {
  /** "Material standard" — symmetrical, the safe default. */
  standard: Easing.bezier(0.4, 0, 0.2, 1),
  /** Element entering. */
  decelerate: Easing.bezier(0, 0, 0.2, 1),
  /** Element leaving. */
  accelerate: Easing.bezier(0.4, 0, 1, 1),
  /** Snappy responses. */
  sharp: Easing.bezier(0.4, 0, 0.6, 1),
} as const;

export type DurationToken = keyof typeof durations;
export type EasingToken = keyof typeof easings;
