import {
  ANDROID_SCRUB_CHASE_MAX_WAIT_MS,
  ANDROID_SCRUB_CHASE_MS,
  buildLockedSeekSocketPayload,
  CLIP_PLAYER_TIME_UPDATE_SEC,
  computeSeekTargetMsForPane,
  nextAndroidChaseTarget,
  resolveLockEnterProgresses,
  resolveLockedSeekProgresses,
  resolveLockedTimelineProgress,
  SCRUB_SEEK_TOLERANCE_SEC,
  shouldApplyScrubSeekSec,
  shouldApplyTraineeRemoteSeek,
  shouldApplyTraineeSeekOnTimeEvent,
  shouldDebounceTraineeSeek,
  shouldEmitTrainerScrub,
  shouldQueueAndroidScrubChase,
  shouldResyncClipOnDrift,
  TRAINEE_SEEK_DEBOUNCE_MS,
  TRAINER_SCRUB_EMIT_MS,
  pausedBeaconIntervalMs,
  shouldHealPlayState,
} from "../clipSeekSync";

describe("clipSeekSync", () => {
  it("uses scrub seek tolerance + Android chase coalesce (filmstrip owns warm paint)", () => {
    expect(TRAINEE_SEEK_DEBOUNCE_MS).toBe(100);
    expect(CLIP_PLAYER_TIME_UPDATE_SEC).toBe(0.1);
    expect(TRAINER_SCRUB_EMIT_MS).toBe(33);
    expect(SCRUB_SEEK_TOLERANCE_SEC).toBeCloseTo(0.12);
    expect(ANDROID_SCRUB_CHASE_MS).toBe(50);
    expect(ANDROID_SCRUB_CHASE_MAX_WAIT_MS).toBeGreaterThan(ANDROID_SCRUB_CHASE_MS);
  });

  it("queues Android chase seeks while scrubbing", () => {
    expect(
      shouldQueueAndroidScrubChase({
        platform: "android",
        scrubbing: true,
        force: false,
      })
    ).toBe(true);
    expect(
      shouldQueueAndroidScrubChase({
        platform: "android",
        scrubbing: true,
        force: true,
      })
    ).toBe(false);
    expect(
      shouldQueueAndroidScrubChase({
        platform: "ios",
        scrubbing: true,
        force: false,
      })
    ).toBe(false);
  });

  it("Android chase coalesces to the latest target", () => {
    expect(nextAndroidChaseTarget(100, 250)).toBe(250);
    expect(nextAndroidChaseTarget(null, 40)).toBe(40);
  });

  it("skips duplicate scrub seeks without reading native currentTime", () => {
    expect(shouldApplyScrubSeekSec(1.25, null)).toBe(true);
    expect(shouldApplyScrubSeekSec(1.25, 1.25)).toBe(false);
    expect(shouldApplyScrubSeekSec(1.26, 1.25)).toBe(true);
    expect(shouldApplyScrubSeekSec(Number.NaN, 1)).toBe(false);
  });

  it("applies trainee seeks immediately (scrub emit already throttled)", () => {
    expect(
      shouldDebounceTraineeSeek({ progress: 0.5, videoId: "a", receivedAt: 1 })
    ).toBe(false);
    expect(
      shouldDebounceTraineeSeek({
        progress: 0.5,
        videoId: "a",
        receivedAt: 1,
        lockProgresses: [1, 2],
      })
    ).toBe(false);
    expect(
      shouldDebounceTraineeSeek({
        progress: 0.5,
        videoId: "a",
        receivedAt: 1,
        scrubbing: true,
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

  it("applies web longer/shorter delta when current progresses differ", () => {
    // longer=pane0 (10s), current [4, 2], scrub to 7 → delta +3 → [7, 5]
    expect(resolveLockedSeekProgresses(7, [10, 8], [4, 2])).toEqual([7, 5]);
    // longer=pane1 (12s), current [3, 5], scrub to 8 → delta +3 → [6, 8]
    expect(resolveLockedSeekProgresses(8, [10, 12], [3, 5])).toEqual([6, 8]);
    // shorter clamps at end
    expect(resolveLockedSeekProgresses(20, [10, 4], [1, 1])).toEqual([10, 4]);
  });

  it("lock enter preserves both scrubbed offsets", () => {
    expect(resolveLockEnterProgresses([2, 4])).toEqual([2, 4]);
    expect(resolveLockEnterProgresses([-1, 3.5])).toEqual([0, 3.5]);
  });

  it("locked timeline progress reads the longer clip", () => {
    expect(resolveLockedTimelineProgress([3, 7], [10, 12])).toBe(7);
    expect(resolveLockedTimelineProgress([3, 7], [12, 10])).toBe(3);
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
    // Unknown local → trust trainer (trainee free-run bug if we drop).
    expect(shouldResyncClipOnDrift(10, undefined, 2)).toBe(true);
  });

  it("ignores trainee heartbeats unless drift exceeds threshold", () => {
    expect(
      shouldApplyTraineeRemoteSeek({
        isScrubbing: false,
        playingHeartbeat: true,
        remoteProgress: 10,
        localProgress: 9.4,
        driftResyncSec: 2,
      })
    ).toBe(false);
    expect(
      shouldApplyTraineeRemoteSeek({
        isScrubbing: false,
        playingHeartbeat: true,
        remoteProgress: 10,
        localProgress: 7,
        driftResyncSec: 2,
      })
    ).toBe(true);
    expect(
      shouldApplyTraineeRemoteSeek({
        isScrubbing: false,
        playingHeartbeat: true,
        remoteProgress: 10,
        localProgress: undefined,
        driftResyncSec: 2,
      })
    ).toBe(true);
    expect(
      shouldApplyTraineeRemoteSeek({
        isScrubbing: true,
        playingHeartbeat: true,
        remoteProgress: 10,
        localProgress: 9.4,
        driftResyncSec: 2,
      })
    ).toBe(true);
  });
});

describe("shouldHealPlayState", () => {
  const base = { scrubbing: false, remotePlaying: true, localPlaying: false, localClipEnded: false };

  it("re-arms play when the trainer is playing and the trainee missed the PLAY", () => {
    expect(shouldHealPlayState(base)).toBe(true);
  });

  it("pauses when the trainer is paused and the trainee missed the PAUSE", () => {
    expect(shouldHealPlayState({ ...base, remotePlaying: false, localPlaying: true })).toBe(false);
  });

  it("does nothing when states already agree or the flag is absent", () => {
    expect(shouldHealPlayState({ ...base, localPlaying: true })).toBeNull();
    expect(shouldHealPlayState({ ...base, remotePlaying: undefined })).toBeNull();
  });

  it("never fights a drag", () => {
    expect(shouldHealPlayState({ ...base, scrubbing: true })).toBeNull();
  });

  it("never restarts a clip that already ended locally, but still allows pausing", () => {
    expect(shouldHealPlayState({ ...base, localClipEnded: true })).toBeNull();
    expect(
      shouldHealPlayState({ ...base, remotePlaying: false, localPlaying: true, localClipEnded: true })
    ).toBe(false);
  });
});

describe("pausedBeaconIntervalMs", () => {
  it("is slower than the playing heartbeat and never below 2.5s", () => {
    expect(pausedBeaconIntervalMs(800)).toBe(2500);
    expect(pausedBeaconIntervalMs(2000)).toBe(6000);
  });
});
