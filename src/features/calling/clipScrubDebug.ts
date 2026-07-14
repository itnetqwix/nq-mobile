/**
 * Scrub pipeline diagnostics — Metro / Logcat while dragging the timeline.
 *
 * On by default in __DEV__. Force on/off:
 *   EXPO_PUBLIC_DEBUG_SCRUB=1 | 0
 *
 * Tags: [scrub:gesture] [scrub:bus] [scrub:seek] [scrub:thumb] [scrub:ui]
 */

type ScrubPhase =
  | "gesture"
  | "bus"
  | "seek"
  | "thumb"
  | "ui"
  | "reject"
  | "summary";

const THROTTLE_MS: Partial<Record<ScrubPhase, number>> = {
  gesture: 120,
  bus: 120,
  seek: 150,
  thumb: 100,
  ui: 200,
  reject: 0,
  summary: 0,
};

let lastAt: Partial<Record<string, number>> = {};

const counters = {
  gestureMove: 0,
  busPublish: 0,
  busReject: 0,
  seekApply: 0,
  seekSkip: 0,
  seekWriteFail: 0,
  thumbRequest: 0,
  thumbOkUri: 0,
  thumbOkNative: 0,
  thumbFail: 0,
  thumbNoFallback: 0,
};

function scrubDebugEnabled(): boolean {
  const flag = process.env.EXPO_PUBLIC_DEBUG_SCRUB;
  if (flag === "0") return false;
  if (flag === "1") return true;
  return typeof __DEV__ !== "undefined" && __DEV__;
}

function throttleKey(phase: ScrubPhase, key?: string): string {
  return key ? `${phase}:${key}` : phase;
}

function shouldEmit(phase: ScrubPhase, key?: string): boolean {
  if (!scrubDebugEnabled()) return false;
  const ms = THROTTLE_MS[phase] ?? 0;
  if (ms <= 0) return true;
  const k = throttleKey(phase, key);
  const now = Date.now();
  const prev = lastAt[k] ?? 0;
  if (now - prev < ms) return false;
  lastAt[k] = now;
  return true;
}

export function logScrub(
  phase: ScrubPhase,
  message: string,
  data?: Record<string, unknown>,
  opts?: { key?: string; force?: boolean }
): void {
  if (!scrubDebugEnabled()) return;
  if (!opts?.force && !shouldEmit(phase, opts?.key)) return;
  // eslint-disable-next-line no-console
  console.log(`[scrub:${phase}] ${message}`, data ?? "");
}

export function scrubDebugResetSession(reason: string): void {
  if (!scrubDebugEnabled()) return;
  counters.gestureMove = 0;
  counters.busPublish = 0;
  counters.busReject = 0;
  counters.seekApply = 0;
  counters.seekSkip = 0;
  counters.seekWriteFail = 0;
  counters.thumbRequest = 0;
  counters.thumbOkUri = 0;
  counters.thumbOkNative = 0;
  counters.thumbFail = 0;
  counters.thumbNoFallback = 0;
  lastAt = {};
  logScrub("summary", `session start (${reason})`, {}, { force: true });
}

export function scrubDebugEndSession(reason: string): void {
  if (!scrubDebugEnabled()) return;
  logScrub(
    "summary",
    `session end (${reason})`,
    { ...counters },
    { force: true }
  );
}

export function scrubDebugCounters() {
  return counters;
}

export function bumpScrubCounter(key: keyof typeof counters): void {
  if (!scrubDebugEnabled()) return;
  counters[key] += 1;
}

export function isScrubDebugEnabled(): boolean {
  return scrubDebugEnabled();
}
