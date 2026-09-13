/**
 * Guard: screenshot fallbacks must stay fast (web canvas is near-instant).
 * If someone reverts to multi-second thumbnail / live retry budgets, fail CI.
 */
import {
  LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID,
  LIVE_CAPTURE_MAX_ATTEMPTS_IOS,
  LIVE_CAPTURE_SETTLE_MS_ANDROID,
  LIVE_CAPTURE_SETTLE_MS_IOS,
  THUMBNAIL_RETRY_TIMEOUT_MS,
  THUMBNAIL_TIMEOUT_MS,
} from "../screenshotCaptureBudgets";

describe("screenshot capture speed budgets", () => {
  it("keeps clip thumbnail timeouts under 2s each", () => {
    expect(THUMBNAIL_TIMEOUT_MS).toBeLessThanOrEqual(2000);
    expect(THUMBNAIL_RETRY_TIMEOUT_MS).toBeLessThanOrEqual(2000);
    expect(THUMBNAIL_TIMEOUT_MS + THUMBNAIL_RETRY_TIMEOUT_MS).toBeLessThanOrEqual(4000);
  });

  it("keeps live capture attempt budget lean", () => {
    expect(LIVE_CAPTURE_MAX_ATTEMPTS_IOS).toBeLessThanOrEqual(3);
    expect(LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID).toBeLessThanOrEqual(3);
    expect(LIVE_CAPTURE_SETTLE_MS_IOS).toBeLessThanOrEqual(80);
    expect(LIVE_CAPTURE_SETTLE_MS_ANDROID).toBeLessThanOrEqual(80);
  });
});
