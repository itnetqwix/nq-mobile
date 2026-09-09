/**
 * Pure helpers for lesson clip readiness / scrub clamp (mobile + tests).
 */

export const MIN_BUFFER_SECONDS = 2.5;
/** Mid-lesson soft unlock: need a real buffered slice, not timer-running alone. */
export const SOFT_BUFFER_AHEAD_SECONDS = 0.25;
/** Leave runway so sync seeks don't land on the buffer edge (instant stall). */
export const REMOTE_SEEK_BUFFER_HEADROOM_SECONDS = 0.5;

export function clampSeekToBufferedEnd(
  targetSeconds: number,
  bufferedEndSeconds: number | null | undefined,
  duration = Infinity,
  headroomSeconds = 0
): number {
  const max = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
  let t = Math.max(0, Math.min(targetSeconds, max));
  if (
    bufferedEndSeconds != null &&
    Number.isFinite(bufferedEndSeconds) &&
    bufferedEndSeconds > 0
  ) {
    const cap = Math.max(0, bufferedEndSeconds - Math.max(0, headroomSeconds));
    t = Math.min(t, cap > 0 ? cap : bufferedEndSeconds);
  }
  return t;
}

export function isBufferReady(args: {
  ready: boolean;
  bufferedAhead: number;
  /** Mid-lesson: accept a short buffer slice — never timer status alone. */
  soft?: boolean;
}): boolean {
  if (!args.ready) return false;
  if (args.soft) {
    return args.bufferedAhead >= SOFT_BUFFER_AHEAD_SECONDS;
  }
  return args.bufferedAhead >= MIN_BUFFER_SECONDS;
}

/** Whether bufferedAhead should flip paneReady (no timer-status shortcut). */
export function shouldMarkPaneBufferedReady(args: {
  bufferedAhead: number;
  timerRunningOrPaused: boolean;
}): boolean {
  return isBufferReady({
    ready: true,
    bufferedAhead: args.bufferedAhead,
    soft: args.timerRunningOrPaused,
  });
}

export type PaneBufferState = {
  ready: boolean;
  /** Explicit ahead seconds — undefined/NaN never counts as buffered. */
  bufferedAhead?: number;
};

/**
 * Decide whether pane reports are enough to emit VIDEO_READY.
 * Missing bufferedAhead must not be treated as MIN_BUFFER_SECONDS.
 */
export function evaluatePaneStatesForReady(args: {
  states: PaneBufferState[];
  needed: number;
  soft?: boolean;
}):
  | { ok: true; minBufferedAhead: number }
  | { ok: false; reason: "not_ready" | "insufficient_buffer"; bufferedAhead: number } {
  const soft = !!args.soft;
  let minBuf = Infinity;
  for (let i = 0; i < args.needed; i += 1) {
    const s = args.states[i];
    const ahead =
      typeof s?.bufferedAhead === "number" && Number.isFinite(s.bufferedAhead)
        ? Math.max(0, s.bufferedAhead)
        : 0;
    if (!s?.ready) {
      return { ok: false, reason: "not_ready", bufferedAhead: ahead };
    }
    if (
      !isBufferReady({
        ready: true,
        bufferedAhead: ahead,
        soft,
      })
    ) {
      return { ok: false, reason: "insufficient_buffer", bufferedAhead: ahead };
    }
    minBuf = Math.min(minBuf, ahead);
  }
  return {
    ok: true,
    minBufferedAhead: Number.isFinite(minBuf)
      ? minBuf
      : soft
        ? SOFT_BUFFER_AHEAD_SECONDS
        : MIN_BUFFER_SECONDS,
  };
}

/** Empty VIDEO_READY only when camera-only, or grace elapsed with clips still absent. */
export function shouldEmitEmptyVideoReady(args: {
  selectedClipCount: number;
  expectSharedClips: boolean;
  graceElapsed: boolean;
}): boolean {
  if (args.selectedClipCount > 0) return false;
  if (!args.expectSharedClips) return true;
  return args.graceElapsed;
}

export function makeTimeRanges(
  ranges: Array<[number, number]>
): {
  length: number;
  start: (i: number) => number;
  end: (i: number) => number;
} {
  return {
    length: ranges.length,
    start: (i) => ranges[i]![0],
    end: (i) => ranges[i]![1],
  };
}

/** Web-parity unlock: LIVE + (no clips | bothVideoReady && localReady). */
export function computeClipsInteractive(args: {
  sessionPhaseLive: boolean;
  clipKey: string;
  bothVideoReady: boolean;
  localReady: boolean;
}): boolean {
  if (!args.sessionPhaseLive) return false;
  if (!args.clipKey) return true;
  return args.bothVideoReady && args.localReady;
}
