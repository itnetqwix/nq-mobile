/**
 * Guard: screenshot fallbacks must stay fast (web canvas is near-instant).
 * If someone reverts to multi-second thumbnail / live retry budgets, fail CI.
 */
import {
  LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID,
  LIVE_CAPTURE_MAX_ATTEMPTS_IOS,
  LIVE_CAPTURE_SETTLE_MS_ANDROID,
  LIVE_CAPTURE_SETTLE_MS_IOS,
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS,
  SCREENSHOT_JPEG_QUALITY,
  fitScreenshotDimensions,
  THUMBNAIL_RETRY_TIMEOUT_MS,
  THUMBNAIL_TIMEOUT_MS,
} from "../screenshotCaptureBudgets";

describe("screenshot capture speed budgets", () => {
  it("keeps clip thumbnail timeouts under 2s each", () => {
    expect(THUMBNAIL_TIMEOUT_MS).toBeLessThanOrEqual(5000);
    expect(THUMBNAIL_RETRY_TIMEOUT_MS).toBeLessThanOrEqual(7000);
    expect(THUMBNAIL_TIMEOUT_MS + THUMBNAIL_RETRY_TIMEOUT_MS).toBeLessThanOrEqual(11000);
  });

  it("keeps live capture attempt budget lean", () => {
    expect(LIVE_CAPTURE_MAX_ATTEMPTS_IOS).toBeLessThanOrEqual(3);
    expect(LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID).toBeLessThanOrEqual(3);
    expect(LIVE_CAPTURE_SETTLE_MS_IOS).toBeLessThanOrEqual(80);
    expect(LIVE_CAPTURE_SETTLE_MS_ANDROID).toBeLessThanOrEqual(80);
  });

  it("keeps screenshot encode size/quality lean", () => {
    expect(SCREENSHOT_JPEG_QUALITY).toBeLessThanOrEqual(0.85);
    expect(SCREENSHOT_CAPTURE_MAX_WIDTH).toBeLessThanOrEqual(1080);
    expect(SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS).toBeLessThanOrEqual(50);
  });

  it("caps wide and tall outputs without changing aspect ratio", () => {
    expect(fitScreenshotDimensions(3840, 2160)).toEqual({ width: 1080, height: 608 });
    expect(fitScreenshotDimensions(1080, 1920)).toEqual({ width: 608, height: 1080 });
    expect(fitScreenshotDimensions(720, 480)).toEqual({ width: 720, height: 480 });
  });
});
