/**
 * Play/pause socket payload parity with web `clipParity.ts`.
 */
import {
  buildPlayPauseEmitPayload,
  clipIdFromPayload,
  isBothClipsPayload,
  MAX_PLAY_SKEW_SEC,
  playStateFromPayload,
  seekProgressFromPayload,
  sentAtFromPayload,
  skewSeconds,
} from "../clipSocketParity";

const userInfo = { from_user: "a", to_user: "b" };

describe("clipSocketParity (web flow match)", () => {
  it("both play carries progress + lockProgresses + sentAt like web", () => {
    const both = buildPlayPauseEmitPayload({
      isPlaying: true,
      both: true,
      userInfo,
      sessionId: "s1",
      progress: 3.5,
      lockProgresses: [3.5, 1.2],
      sentAt: 1000,
    });
    expect(both).toMatchObject({
      both: true,
      isPlaying: true,
      progress: 3.5,
      sentAt: 1000,
      lockProgresses: [3.5, 1.2],
      number: "all",
    });
  });

  it("single pause carries videoId", () => {
    const single = buildPlayPauseEmitPayload({
      isPlaying: false,
      both: false,
      videoId: "c1",
      userInfo,
    });
    expect(single.videoId).toBe("c1");
    expect(single.isPlaying).toBe(false);
    expect(single.progress).toBeUndefined();
  });

  it("reads web payload fields the same way", () => {
    expect(clipIdFromPayload({ videoId: "x" })).toBe("x");
    expect(isBothClipsPayload({ both: true }, false)).toBe(true);
    expect(isBothClipsPayload({}, true)).toBe(true);
    expect(playStateFromPayload({ action: "play" })).toBe(true);
    expect(seekProgressFromPayload({ progress: 12.5 })).toBe(12.5);
    expect(seekProgressFromPayload({})).toBeNull();
  });

  it("caps play skew like web MAX_PLAY_SKEW_SEC", () => {
    expect(MAX_PLAY_SKEW_SEC).toBeCloseTo(0.35);
    expect(sentAtFromPayload({ sentAt: 100 })).toBe(100);
    expect(sentAtFromPayload({})).toBeUndefined();
    expect(skewSeconds(undefined)).toBe(0);
    expect(skewSeconds(Date.now())).toBeLessThanOrEqual(MAX_PLAY_SKEW_SEC);
    expect(skewSeconds(Date.now() - 5000)).toBeCloseTo(MAX_PLAY_SKEW_SEC);
  });
});
