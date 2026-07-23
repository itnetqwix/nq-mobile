/**
 * Pure helpers for lesson clip readiness / scrub clamp (mobile + tests).
 */

export const MIN_BUFFER_SECONDS = 2.5;

export function clampSeekToBufferedEnd(
  targetSeconds: number,
  bufferedEndSeconds: number | null | undefined,
  duration = Infinity
): number {
  const max = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
  let t = Math.max(0, Math.min(targetSeconds, max));
  if (
    bufferedEndSeconds != null &&
    Number.isFinite(bufferedEndSeconds) &&
    bufferedEndSeconds > 0
  ) {
    t = Math.min(t, bufferedEndSeconds);
  }
  return t;
}

export function isBufferReady(args: {
  ready: boolean;
  bufferedAhead: number;
}): boolean {
  return args.ready && args.bufferedAhead >= MIN_BUFFER_SECONDS;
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
