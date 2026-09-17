/**
 * Capture quality ladder: Plus ≤360p, Pro ≤1080p, Max ≤2K. No 480p.
 */
import {
  allowedCaptureTiers,
  longEdgeForTier,
  recordingMaxLongEdge,
  recordingQualityLadder,
} from "../recordingQuality";

describe("recording capture quality ladder", () => {
  it("keeps plan caps Plus 360 / Pro 1080 / Max 1440", () => {
    expect(recordingMaxLongEdge("plus_5gb")).toBe(360);
    expect(recordingMaxLongEdge("pro_10gb")).toBe(1080);
    expect(recordingMaxLongEdge("max_25gb")).toBe(1440);
    expect(recordingMaxLongEdge("free")).toBe(0);
  });

  it("Plus only offers 360p", () => {
    expect(allowedCaptureTiers(360)).toEqual(["360p"]);
    expect(allowedCaptureTiers(recordingMaxLongEdge("plus_5gb"))).toEqual([
      "360p",
    ]);
  });

  it("Pro offers steps through 1080p", () => {
    expect(allowedCaptureTiers(1080)).toEqual(["360p", "720p", "1080p"]);
  });

  it("Max offers full ladder including 2k", () => {
    expect(allowedCaptureTiers(1440)).toEqual([
      "360p",
      "720p",
      "1080p",
      "2k",
    ]);
  });

  it("never lists a tier above the source long-edge", () => {
    expect(recordingQualityLadder(1440, 720).map((s) => s.tier)).toEqual([
      "360p",
      "720p",
    ]);
  });

  it("maps tier labels to long edges", () => {
    expect(longEdgeForTier("360p")).toBe(360);
    expect(longEdgeForTier("720p")).toBe(720);
    expect(longEdgeForTier("1080p")).toBe(1080);
    expect(longEdgeForTier("2k")).toBe(1440);
  });
});
