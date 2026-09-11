import {
  clampSeekToBufferedEnd,
  computeClipsInteractive,
  evaluatePaneStatesForReady,
  isBufferReady,
  MIN_BUFFER_SECONDS,
  shouldEmitEmptyVideoReady,
  shouldMarkPaneBufferedReady,
  SOFT_BUFFER_AHEAD_SECONDS,
} from "../lessonVideoReadyUtils";

describe("lessonVideoReadyUtils", () => {
  it("clamps seek into buffered end", () => {
    expect(clampSeekToBufferedEnd(40, 25, 60)).toBe(25);
    expect(clampSeekToBufferedEnd(10, 25, 60)).toBe(10);
    expect(clampSeekToBufferedEnd(10, null, 60)).toBe(10);
    expect(clampSeekToBufferedEnd(-1, 25, 60)).toBe(0);
    expect(clampSeekToBufferedEnd(90, 80, 60)).toBe(60);
  });

  it("leaves headroom for remote sync seeks", () => {
    expect(clampSeekToBufferedEnd(40, 25, 60, 0.5)).toBe(24.5);
    expect(clampSeekToBufferedEnd(10, 25, 60, 0.5)).toBe(10);
  });

  it("requires min buffer ahead when marked ready", () => {
    expect(
      isBufferReady({ ready: true, bufferedAhead: MIN_BUFFER_SECONDS })
    ).toBe(true);
    expect(isBufferReady({ ready: true, bufferedAhead: 1 })).toBe(false);
    expect(
      isBufferReady({ ready: false, bufferedAhead: MIN_BUFFER_SECONDS })
    ).toBe(false);
  });

  it("soft mid-lesson still needs a real buffer slice (not timer alone)", () => {
    expect(
      isBufferReady({ ready: true, bufferedAhead: 0, soft: true })
    ).toBe(false);
    expect(
      isBufferReady({
        ready: true,
        bufferedAhead: SOFT_BUFFER_AHEAD_SECONDS,
        soft: true,
      })
    ).toBe(true);
    expect(
      shouldMarkPaneBufferedReady({
        bufferedAhead: 0,
        timerRunningOrPaused: true,
      })
    ).toBe(false);
    expect(
      shouldMarkPaneBufferedReady({
        bufferedAhead: MIN_BUFFER_SECONDS,
        timerRunningOrPaused: false,
      })
    ).toBe(true);
  });

  it("evaluatePaneStatesForReady rejects readyToPlay without buffer", () => {
    const missing = evaluatePaneStatesForReady({
      states: [{ ready: true }, { ready: true }],
      needed: 1,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toBe("insufficient_buffer");

    const short = evaluatePaneStatesForReady({
      states: [{ ready: true, bufferedAhead: 1 }],
      needed: 1,
    });
    expect(short.ok).toBe(false);

    const ok = evaluatePaneStatesForReady({
      states: [{ ready: true, bufferedAhead: MIN_BUFFER_SECONDS }],
      needed: 1,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.minBufferedAhead).toBe(MIN_BUFFER_SECONDS);
  });

  it("evaluatePaneStatesForReady soft mid-lesson needs SOFT_BUFFER_AHEAD", () => {
    expect(
      evaluatePaneStatesForReady({
        states: [{ ready: true, bufferedAhead: 0 }],
        needed: 1,
        soft: true,
      }).ok
    ).toBe(false);
    expect(
      evaluatePaneStatesForReady({
        states: [{ ready: true, bufferedAhead: SOFT_BUFFER_AHEAD_SECONDS }],
        needed: 1,
        soft: true,
      }).ok
    ).toBe(true);
  });

  it("marks pane ready from buffer report without requiring playback", () => {
    // Simulates ClipPlayer readyToPlay + bufferedPosition while paused.
    expect(
      shouldMarkPaneBufferedReady({
        bufferedAhead: MIN_BUFFER_SECONDS,
        timerRunningOrPaused: false,
      })
    ).toBe(true);
    const verdict = evaluatePaneStatesForReady({
      states: [{ ready: true, bufferedAhead: MIN_BUFFER_SECONDS }],
      needed: 1,
      soft: false,
    });
    expect(verdict.ok).toBe(true);
  });

  it("shouldEmitEmptyVideoReady waits for booking clips until grace", () => {
    expect(
      shouldEmitEmptyVideoReady({
        selectedClipCount: 0,
        expectSharedClips: false,
        graceElapsed: false,
      })
    ).toBe(true);
    expect(
      shouldEmitEmptyVideoReady({
        selectedClipCount: 0,
        expectSharedClips: true,
        graceElapsed: false,
      })
    ).toBe(false);
    expect(
      shouldEmitEmptyVideoReady({
        selectedClipCount: 0,
        expectSharedClips: true,
        graceElapsed: true,
      })
    ).toBe(true);
    expect(
      shouldEmitEmptyVideoReady({
        selectedClipCount: 2,
        expectSharedClips: true,
        graceElapsed: true,
      })
    ).toBe(false);
  });

  it("clipsInteractive requires bothVideoReady for selected clips", () => {
    expect(
      computeClipsInteractive({
        sessionPhaseLive: true,
        clipKey: "a",
        bothVideoReady: false,
        localReady: true,
      })
    ).toBe(false);
    expect(
      computeClipsInteractive({
        sessionPhaseLive: true,
        clipKey: "a",
        bothVideoReady: true,
        localReady: true,
      })
    ).toBe(true);
    expect(
      computeClipsInteractive({
        sessionPhaseLive: true,
        clipKey: "",
        bothVideoReady: false,
        localReady: false,
      })
    ).toBe(true);
    expect(
      computeClipsInteractive({
        sessionPhaseLive: false,
        clipKey: "a",
        bothVideoReady: true,
        localReady: true,
      })
    ).toBe(false);
  });
});
