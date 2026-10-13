/**
 * Screenshot capture timing budgets — kept separate so unit tests can import
 * without pulling expo-video-thumbnails / view-shot native modules.
 */

/**
 * Clip thumbnail: native frame grab from a (often remote) video must open and seek the file, which
 * routinely takes more than 1.5s on mobile networks — too tight a budget made captures fail.
 */
export const THUMBNAIL_TIMEOUT_MS = 4_000;
export const THUMBNAIL_RETRY_TIMEOUT_MS = 6_000;
/** Whole-capture watchdog so the Screenshot button can never stay disabled after a hung capture. */
export const SCREENSHOT_CAPTURE_WATCHDOG_MS = 25_000;

/** Live RTCView view-shot — lean vs older 4–6 attempt ramps. */
export const LIVE_CAPTURE_MAX_ATTEMPTS_IOS = 2;
export const LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID = 3;
export const LIVE_CAPTURE_SETTLE_MS_IOS = 32;
export const LIVE_CAPTURE_SETTLE_MS_ANDROID = 48;

/** Encode / layout caps — keep encodes cheap for mid-lesson capture. */
export const SCREENSHOT_JPEG_QUALITY = 0.82;
export const SCREENSHOT_CAPTURE_MAX_WIDTH = 1080;
export const SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS = 40;

export function fitScreenshotDimensions(
  width: number,
  height: number,
  maxLongEdge = SCREENSHOT_CAPTURE_MAX_WIDTH
): { width: number; height: number } {
  const sourceW = Math.max(1, Math.round(width));
  const sourceH = Math.max(1, Math.round(height));
  const scale = Math.min(1, maxLongEdge / Math.max(sourceW, sourceH));
  return {
    width: Math.max(1, Math.round(sourceW * scale)),
    height: Math.max(1, Math.round(sourceH * scale)),
  };
}
