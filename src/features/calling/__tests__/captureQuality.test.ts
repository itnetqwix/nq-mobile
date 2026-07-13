import {
  isNearlyBlankLuminance,
  meanLuminanceFromRgba,
  BLANK_CAPTURE_MAX_MEAN_LUMA,
} from "../captureQualityMath";

describe("captureQualityMath", () => {
  it("detects near-black frames from luma", () => {
    const black = new Uint8Array(4 * 64).fill(0);
    expect(meanLuminanceFromRgba(black, 1)).toBeLessThan(BLANK_CAPTURE_MAX_MEAN_LUMA);
    expect(isNearlyBlankLuminance(meanLuminanceFromRgba(black, 1))).toBe(true);
  });

  it("accepts bright frames", () => {
    const white = new Uint8Array(4 * 64).fill(255);
    expect(isNearlyBlankLuminance(meanLuminanceFromRgba(white, 1))).toBe(false);
  });
});
