import {
  isActivelySpeaking,
  smoothSpeakingLevel,
} from "../speakingLevels";

describe("speakingLevels", () => {
  it("thresholds quiet levels as not speaking", () => {
    expect(isActivelySpeaking(0)).toBe(false);
    expect(isActivelySpeaking(0.05)).toBe(false);
    expect(isActivelySpeaking(0.08)).toBe(true);
  });

  it("decays smoothly when audio drops", () => {
    const mid = smoothSpeakingLevel(0.5, 0);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(0.5);
    let level = 0.4;
    for (let i = 0; i < 40; i++) level = smoothSpeakingLevel(level, 0);
    expect(level).toBe(0);
  });

  it("ramps up on real speech", () => {
    expect(smoothSpeakingLevel(0, 0.4)).toBeGreaterThanOrEqual(0.4);
  });
});
