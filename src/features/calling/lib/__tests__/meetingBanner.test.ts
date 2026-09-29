import { LESSON_SESSION_PHASE } from "../../../../lib/sessions/sessionContract";
import { buildClipStallBanner, buildReadinessBanner } from "../meetingBanner";

describe("buildReadinessBanner", () => {
  const base = {
    clipsInteractive: false,
    bothInLesson: true,
    sessionPhase: LESSON_SESSION_PHASE.BUFFERING_VIDEO,
    countdownSecondsLeft: null as number | null,
    localReady: false,
    hasClips: true,
  };

  it("returns null when not both in lesson or already interactive", () => {
    expect(buildReadinessBanner({ ...base, bothInLesson: false })).toBeNull();
    expect(buildReadinessBanner({ ...base, clipsInteractive: true })).toBeNull();
  });

  it("shows loading / syncing for both roles when clips present", () => {
    expect(buildReadinessBanner(base)).toBe("Loading videos…");
    expect(buildReadinessBanner({ ...base, localReady: true })).toBe(
      "Video Syncing..."
    );
  });

  it("leaves the countdown to the timer chip; keeps both-ready copy", () => {
    expect(
      buildReadinessBanner({
        ...base,
        sessionPhase: LESSON_SESSION_PHASE.COUNTDOWN,
        countdownSecondsLeft: 7,
      })
    ).toBeNull();
    expect(
      buildReadinessBanner({
        ...base,
        sessionPhase: LESSON_SESSION_PHASE.BOTH_READY,
      })
    ).toBe("Both ready — starting soon…");
  });

  it("skips sync copy when there are no clips", () => {
    expect(buildReadinessBanner({ ...base, hasClips: false })).toBeNull();
  });
});

describe("buildClipStallBanner", () => {
  it("prefers local buffering over peer waiting", () => {
    expect(
      buildClipStallBanner({ localBuffering: true, peerBuffering: true })
    ).toBe("Buffering…");
    expect(
      buildClipStallBanner({ localBuffering: true, peerBuffering: false })
    ).toBe("Buffering…");
  });

  it("shows waiting when only the peer is stalling", () => {
    expect(
      buildClipStallBanner({ localBuffering: false, peerBuffering: true })
    ).toBe("Waiting for partner's video…");
  });

  it("returns null when neither side is stalling", () => {
    expect(
      buildClipStallBanner({ localBuffering: false, peerBuffering: false })
    ).toBeNull();
  });
});
