/**
 * Play/pause socket payload parity with web `clipParity.ts`.
 */
import {
  buildPlayPauseEmitPayload,
  clipIdFromPayload,
  isBothClipsPayload,
  playStateFromPayload,
  seekProgressFromPayload,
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
});
