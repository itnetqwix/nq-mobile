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

  it("Max records a portrait phone at 1080 wide, not ~650 wide", () => {
    const size = resolveCaptureSize({
      planId: "max_25gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 1179,
      sourceH: 2556,
      maxLongEdge: 1440,
    });

    expect(size.width).toBe(1080);
    expect(size.width / size.height).toBeCloseTo(1179 / 2556, 2);
  });

  it("Pro records a portrait phone at 720 wide", () => {
    const size = resolveCaptureSize({
      planId: "pro_10gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 1080,
      sourceH: 2400,
      maxLongEdge: 1080,
    });
    expect(size.width).toBe(720);
  });

  it("never upscales past the screen's own width", () => {
    const size = resolveCaptureSize({
      planId: "max_25gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 720,
      sourceH: 1600,
      maxLongEdge: 1440,
    });
    expect(size.width).toBeLessThanOrEqual(720);
  });

  it("Plus stays at 360 long edge", () => {
    const size = resolveCaptureSize({
      planId: "plus_5gb",
      deviceClass: "phone",
      orientation: "portrait",
      sourceW: 1080,
      sourceH: 2400,
    });
    expect(size.height).toBeLessThanOrEqual(360);
  });
});
