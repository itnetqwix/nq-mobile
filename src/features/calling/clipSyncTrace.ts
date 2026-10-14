/**
 * Play/pause + seek sync tracing for two-phone USB testing.
 *
 * Same switch as clipScrubDebug (`EXPO_PUBLIC_DEBUG_SCRUB=1|0`, default on in __DEV__).
 *   adb -s <serial> logcat -v time ReactNativeJS:V *:S | grep -E "sync:|scrub:"
 *
 * Tags: [sync:tx] trainer emit, [sync:rx] trainee receive, [sync:player] player calls, [sync:gate] dropped input.
 * Every line carries a wall-clock `t` so tx → rx → player.play() deltas can be diffed across phones.
 */

type SyncPhase = "tx" | "rx" | "player" | "gate";

function syncTraceEnabled(): boolean {
  const flag = process.env.EXPO_PUBLIC_DEBUG_SCRUB;
  if (flag === "0") return false;
  if (flag === "1") return true;
  return typeof __DEV__ !== "undefined" && __DEV__;
}

const lastGateAt: Record<string, number> = {};

export function syncTrace(
  phase: SyncPhase,
  message: string,
  data?: Record<string, unknown>
): void {
  if (!syncTraceEnabled()) return;
  // Gate drops can repeat on every touch sample — keep one line per reason per 500ms.
  if (phase === "gate") {
    const now = Date.now();
    if (now - (lastGateAt[message] ?? 0) < 500) return;
    lastGateAt[message] = now;
  }
  // eslint-disable-next-line no-console
  console.log(`[sync:${phase}] ${message}`, { t: Date.now(), ...data });
}
