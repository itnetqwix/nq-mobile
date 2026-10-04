/**
 * npx jest src/features/calling/lib/__tests__/recordingCaptureSize.test.ts
 */
import { resolveCaptureSize } from "../../recordingQuality";

describe("resolveCaptureSize maxLongEdge", () => {
  it("uses server entitlement long-edge when provided", () => {
    const size = resolveCaptureSize({
      planId: "pro_10gb",
      deviceClass: "phone",
      orientation: "portrait",
      maxLongEdge: 360,
    });
    expect(size.longEdge).toBeLessThanOrEqual(360);
  });

  it("falls back to plan long-edge when entitlement omitted", () => {
    const size = resolveCaptureSize({
      planId: "plus_5gb",
      deviceClass: "phone",
      orientation: "portrait",
    });
    expect(size.longEdge).toBeLessThanOrEqual(360);
  });

  it("preserves a tall phone screen aspect instead of forcing 9:16", () => {
    const size = resolveCaptureSize({
      planId: "pro_10gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 430,
      sourceH: 932,
      maxLongEdge: 720,
    });

    expect(size.height).toBe(720);
    expect(size.width / size.height).toBeCloseTo(430 / 932, 2);
    expect(size.width / size.height).not.toBeCloseTo(9 / 16, 2);
  });

  it("reaches the 2K long edge from a pixel-sized iPhone screen", () => {
    const size = resolveCaptureSize({
      planId: "max_25gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 1179,
      sourceH: 2556,
      maxLongEdge: 1440,
    });

    expect(size.height).toBe(1440);
    expect(size.width / size.height).toBeCloseTo(1179 / 2556, 2);
  });
});
