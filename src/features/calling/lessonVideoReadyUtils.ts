/**
 * Pure helpers for lesson clip readiness / scrub clamp (mobile + tests).
 */

export const MIN_BUFFER_SECONDS = 2.5;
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
  /** Mid-lesson: player readyToPlay is enough — don't wait for 2.5s. */
  soft?: boolean;
}): boolean {
  if (!args.ready) return false;
  if (args.soft) return true;
  return args.bufferedAhead >= MIN_BUFFER_SECONDS;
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
