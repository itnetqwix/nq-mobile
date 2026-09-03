import { LESSON_SESSION_PHASE } from "../../../../lib/sessions/sessionContract";
import { buildReadinessBanner } from "../meetingBanner";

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

  it("shows countdown copy", () => {
    expect(
      buildReadinessBanner({
        ...base,
        sessionPhase: LESSON_SESSION_PHASE.COUNTDOWN,
        countdownSecondsLeft: 7,
      })
    ).toBe("Both ready — starting in 7s");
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
