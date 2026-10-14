import { splashColors } from "../../theme/splashColors";

/** Minimum time the branded splash stays visible: long enough for the finger snap, logo reveal, tagline and progress to play out. */
export const SPLASH_MIN_DISPLAY_MS = 1800;

/** Hard cap — never block launch longer than this. */
export const SPLASH_MAX_WAIT_MS = 8_000;

/** Iris reveal of the splash over the already-mounted app (see `REVEAL_MS` in splashMotion). */
export const SPLASH_EXIT_ANIMATION_MS = 800;

/** Backdrop gradient (top → bottom). The JS backdrop and the Skia iris overlay must use the same stops. */
export const SPLASH_GRADIENT_COLORS = [splashColors.bgLightTop, splashColors.bgLight, "#D3E4FF"] as const;
export const SPLASH_GRADIENT_STOPS = [0, 0.55, 1] as const;

/** Cold-start splash — light brand wash (not dark navy). */
export const SPLASH_BG_LIGHT = splashColors.bgLight;
export const SPLASH_BG_LIGHT_TOP = splashColors.bgLightTop;
export const SPLASH_ACCENT = splashColors.accent;
export const SPLASH_TEXT = splashColors.text;
export const SPLASH_TEXT_MUTED = splashColors.textMuted;

/** @deprecated Use SPLASH_BG_LIGHT — kept for native splash migration. */
export const SPLASH_BRAND_NAVY = splashColors.brandNavy;

/** How much longer to hold the splash, given how long it has been on screen. */
export function splashRemainingMs(elapsedMs: number, minDisplayMs: number = SPLASH_MIN_DISPLAY_MS): number {
  return Math.max(0, minDisplayMs - elapsedMs);
}
