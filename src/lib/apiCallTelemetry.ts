/** Dev-only REST call counter — surfaces API storms in Metro logs. */

import { isInAuthGracePeriod } from "./auth/authSessionGuard";

type ApiCallEntry = { method: string; url: string; at: number };

const ROLLING_WINDOW_MS = 60_000;
const WARN_PER_MINUTE = 80;
/** Post-login home hydrate routinely fires ~10–15 GETs; only warn on real storms. */
const WARN_BURST_PER_SEC = 20;

let calls: ApiCallEntry[] = [];
let lastBurstWarnAt = 0;

function trim() {
  const cutoff = Date.now() - ROLLING_WINDOW_MS;
  calls = calls.filter((c) => c.at >= cutoff);
}

/** Top repeated endpoints in the window, so a storm names its culprit. */
function topEndpoints(limit = 5): string {
  const counts = new Map<string, number>();
  for (const c of calls) {
    const key = `${c.method} ${c.url.split("?")[0]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k, n]) => `${n}x ${k}`)
    .join(" | ");
}

export function recordApiCall(method: string, url: string): void {
  if (!__DEV__) return;
  const now = Date.now();
  calls.push({ method: method.toUpperCase(), url, at: now });
  trim();

  // Expected parallel hydrate right after sign-in — don't yellow-box it.
  if (isInAuthGracePeriod()) return;

  const lastSecond = calls.filter((c) => c.at >= now - 1_000).length;
  if (lastSecond >= WARN_BURST_PER_SEC && now - lastBurstWarnAt > 8_000) {
    lastBurstWarnAt = now;
    // eslint-disable-next-line no-console
    console.warn(
      `[api-telemetry] burst: ${lastSecond} REST calls in the last second (${calls.length} in 60s) top: ${topEndpoints()}`
    );
  }

  if (calls.length === WARN_PER_MINUTE || calls.length === WARN_PER_MINUTE * 2) {
    // eslint-disable-next-line no-console
    console.warn(
      `[api-telemetry] ${calls.length} REST calls in the last 60s — check invalidation / polling loops. top: ${topEndpoints()}`
    );
  }
}

export function getApiCallStats(): { last60s: number; last1s: number } {
  trim();
  const now = Date.now();
  return {
    last60s: calls.length,
    last1s: calls.filter((c) => c.at >= now - 1_000).length,
  };
}

export function resetApiCallTelemetry(): void {
  calls = [];
}
