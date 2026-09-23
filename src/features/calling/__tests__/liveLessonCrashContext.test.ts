import {
  clearLiveLessonCrashContext,
  getLiveLessonCrashContext,
  setLiveLessonCrashContext,
} from "../liveLessonCrashContext";

describe("liveLessonCrashContext", () => {
  afterEach(() => {
    clearLiveLessonCrashContext();
  });

  it("merges patches for incident/heartbeat tags", () => {
    setLiveLessonCrashContext({ recordingLive: true, clipCount: 2 });
    setLiveLessonCrashContext({ pcGeneration: 3 });
    expect(getLiveLessonCrashContext()).toEqual({
      recordingLive: true,
      clipCount: 2,
      pcGeneration: 3,
    });
  });
});
