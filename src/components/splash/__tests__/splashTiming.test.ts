import {
  SPLASH_EXIT_ANIMATION_MS,
  SPLASH_MAX_WAIT_MS,
  SPLASH_MIN_DISPLAY_MS,
  splashRemainingMs,
} from "../splashConstants";

describe("splash timing", () => {
  it("holds the branded splash for two seconds", () => {
    expect(SPLASH_MIN_DISPLAY_MS).toBe(2000);
  });

  it("keeps holding when the app is ready early", () => {
    expect(splashRemainingMs(100)).toBe(1900);
    expect(splashRemainingMs(0)).toBe(2000);
  });

  it("exits immediately once the minimum has passed (slow boot is not delayed further)", () => {
    expect(splashRemainingMs(2000)).toBe(0);
    expect(splashRemainingMs(5000)).toBe(0);
  });

  it("never blocks launch beyond the failsafe", () => {
    expect(SPLASH_MAX_WAIT_MS).toBeGreaterThan(SPLASH_MIN_DISPLAY_MS + SPLASH_EXIT_ANIMATION_MS);
  });
});
