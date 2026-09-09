import { LESSON_NETWORK_TIER_CONFIG } from "../lessonNetworkTier";

describe("lessonNetworkTier clip sync floors", () => {
  it("keeps normal tier near web 400ms play progress parity", () => {
    const n = LESSON_NETWORK_TIER_CONFIG.normal;
    expect(n.clipProgressEmitMs).toBe(400);
    expect(n.clipHeartbeatEmitMs).toBe(800);
    expect(n.clipDriftResyncSec).toBeCloseTo(0.35);
  });

  it("degrades gently on fair/slow without returning to multi-second lag", () => {
    expect(LESSON_NETWORK_TIER_CONFIG.fair.clipProgressEmitMs).toBeLessThanOrEqual(800);
    expect(LESSON_NETWORK_TIER_CONFIG.slow.clipProgressEmitMs).toBeLessThanOrEqual(1500);
    expect(LESSON_NETWORK_TIER_CONFIG.offline.clipProgressEmitMs).toBeLessThanOrEqual(1500);
    expect(LESSON_NETWORK_TIER_CONFIG.normal.clipProgressEmitMs).toBeLessThan(
      LESSON_NETWORK_TIER_CONFIG.offline.clipProgressEmitMs
    );
  });

  it("never hides local self-PIP (web parity)", () => {
    for (const tier of Object.values(LESSON_NETWORK_TIER_CONFIG)) {
      expect(tier.hideLocalPipInClipMode).toBe(false);
    }
  });
});
