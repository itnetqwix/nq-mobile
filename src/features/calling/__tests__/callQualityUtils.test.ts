import { buildCallQualitySocketPayload } from "../callQualityUtils";

const base = {
  rttMs: 40,
  jitterMs: 5,
  packetLossPct: 0,
  iceConnectionState: "connected",
};

describe("buildCallQualitySocketPayload", () => {
  it("scores a healthy connected window", () => {
    const { quality } = buildCallQualitySocketPayload(base, "trainee");
    expect(quality.overallScore).toBe(100);
    expect(quality.rtt).toBeCloseTo(0.04);
  });

  it("withholds the score while ICE is down — a stall is not a quality reading", () => {
    for (const ice of ["disconnected", "failed", "checking", "new", "unknown"]) {
      const p = buildCallQualitySocketPayload(
        { ...base, packetLossPct: 100, iceConnectionState: ice },
        "trainee"
      );
      expect(p.quality.overallScore).toBeUndefined();
      // Raw numbers still go out so the debug pack can show the stall.
      expect(p.quality.packetLossPct).toBe(100);
      expect(p.iceConnectionState).toBe(ice);
    }
  });

  it("still scores real heavy loss on a connected path", () => {
    const { quality } = buildCallQualitySocketPayload(
      { ...base, packetLossPct: 20 },
      "trainer"
    );
    expect(quality.overallScore).toBe(0);
  });

  it("sends no score when there are no stats yet", () => {
    const { quality } = buildCallQualitySocketPayload(
      { rttMs: null, jitterMs: null, packetLossPct: null, iceConnectionState: "connected" },
      "trainee"
    );
    expect(quality.overallScore).toBeUndefined();
    expect(quality.rtt).toBeNull();
  });
});
