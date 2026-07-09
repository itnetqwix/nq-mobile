import { splashColors } from "../../theme/splashColors";

/** Minimum time the branded splash stays visible (feels intentional, not a flash). */
export const SPLASH_MIN_DISPLAY_MS = 900;

/** Hard cap — never block launch longer than this. */
export const SPLASH_MAX_WAIT_MS = 8_000;

/** Exit fade before revealing the app shell. */
export const SPLASH_EXIT_ANIMATION_MS = 280;

/** Cold-start splash — light brand wash (not dark navy). */
export const SPLASH_BG_LIGHT = splashColors.bgLight;
export const SPLASH_BG_LIGHT_TOP = splashColors.bgLightTop;
export const SPLASH_ACCENT = splashColors.accent;
export const SPLASH_TEXT = splashColors.text;
export const SPLASH_TEXT_MUTED = splashColors.textMuted;

/** @deprecated Use SPLASH_BG_LIGHT — kept for native splash migration. */
export const SPLASH_BRAND_NAVY = splashColors.brandNavy;
