/**
 * Screenshot capture timing budgets — kept separate so unit tests can import
 * without pulling expo-video-thumbnails / view-shot native modules.
 */

/** Clip thumbnail: one quick try + one retry (web canvas is near-instant). */
export const THUMBNAIL_TIMEOUT_MS = 1_500;
export const THUMBNAIL_RETRY_TIMEOUT_MS = 1_500;

/** Live RTCView view-shot — lean vs older 4–6 attempt ramps. */
export const LIVE_CAPTURE_MAX_ATTEMPTS_IOS = 2;
export const LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID = 3;
export const LIVE_CAPTURE_SETTLE_MS_IOS = 32;
export const LIVE_CAPTURE_SETTLE_MS_ANDROID = 48;

/** Encode / layout caps — keep encodes cheap for mid-lesson capture. */
export const SCREENSHOT_JPEG_QUALITY = 0.82;
export const SCREENSHOT_CAPTURE_MAX_WIDTH = 1080;
export const SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS = 40;
