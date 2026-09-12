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
});
