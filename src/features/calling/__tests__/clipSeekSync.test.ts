import {
  buildLockedSeekSocketPayload,
  CLIP_PLAYER_TIME_UPDATE_SEC,
  computeSeekTargetMsForPane,
  resolveLockedSeekProgresses,
  shouldApplyTraineeSeekOnTimeEvent,
  shouldDebounceTraineeSeek,
  shouldEmitTrainerScrub,
  shouldResyncClipOnDrift,
  TRAINEE_SEEK_DEBOUNCE_MS,
  TRAINER_SCRUB_EMIT_MS,
} from "../clipSeekSync";

describe("clipSeekSync", () => {
  it("uses 100ms trainee debounce and 100ms player time updates", () => {
    expect(TRAINEE_SEEK_DEBOUNCE_MS).toBe(100);
    expect(CLIP_PLAYER_TIME_UPDATE_SEC).toBe(0.1);
    expect(TRAINER_SCRUB_EMIT_MS).toBe(80);
  });

  it("debounces single-pane trainee seeks but not locked dual scrub", () => {
    expect(
      shouldDebounceTraineeSeek({ progress: 0.5, videoId: "a", receivedAt: 1 })
    ).toBe(true);
    expect(
      shouldDebounceTraineeSeek({
        progress: 0.5,
        videoId: "a",
        receivedAt: 1,
        lockProgresses: [1, 2],
      })
    ).toBe(false);
  });

  it("computes per-pane seek ms from hint", () => {
    expect(
      computeSeekTargetMsForPane(
        { progress: 1.25, videoId: "clip-a", receivedAt: 1 },
        0,
        "clip-a",
        false
      )
    ).toBe(1250);
    expect(
      computeSeekTargetMsForPane(
        {
          progress: 0,
          videoId: "clip-a",
          receivedAt: 1,
          lockProgresses: [2.5, 3.1],
        },
        1,
        "clip-b",
        true
      )
    ).toBe(3100);
    expect(
      computeSeekTargetMsForPane(
        { progress: 1, videoId: "other", receivedAt: 1 },
        0,
        "clip-a",
        false
      )
    ).toBeNull();
  });

  it("throttles trainer scrub emits", () => {
    const t0 = 1000;
    expect(shouldEmitTrainerScrub(t0 + TRAINER_SCRUB_EMIT_MS, t0)).toBe(true);
    expect(shouldEmitTrainerScrub(t0 + TRAINER_SCRUB_EMIT_MS - 1, t0)).toBe(false);
  });

  it("builds locked seek socket payload", () => {
    expect(
      buildLockedSeekSocketPayload({
        videoId: "a",
        progress: 1.5,
        lockProgresses: [1.5, 1.5],
        scrubbing: true,
        sessionId: "sess",
        userInfo: { id: "u1" },
      })
    ).toEqual({
      videoId: "a",
      progress: 1.5,
      lockProgresses: [1.5, 1.5],
      both: true,
      scrubbing: true,
      userInfo: { id: "u1" },
      sessionId: "sess",
    });
  });

  it("clamps locked seek progresses to each clip duration", () => {
    expect(resolveLockedSeekProgresses(12, [10, 8])).toEqual([10, 8]);
  });

  it("routes trainee time events: scrub vs drift heartbeat", () => {
    expect(
      shouldApplyTraineeSeekOnTimeEvent({ isScrubbing: true, playingHeartbeat: true })
    ).toBe(true);
    expect(
      shouldApplyTraineeSeekOnTimeEvent({ isScrubbing: false, playingHeartbeat: false })
    ).toBe(true);
    expect(
      shouldApplyTraineeSeekOnTimeEvent({ isScrubbing: false, playingHeartbeat: true })
    ).toBe(false);
  });

  it("resyncs when drift exceeds tier threshold", () => {
    expect(shouldResyncClipOnDrift(10, 7, 2)).toBe(true);
    expect(shouldResyncClipOnDrift(10, 9, 2)).toBe(false);
    expect(shouldResyncClipOnDrift(10, undefined, 2)).toBe(false);
  });
});
