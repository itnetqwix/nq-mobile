/**
 * Lightweight network-online store.
 *
 * NetInfo drives instant offline detection; axios interceptors still
 * refine state when requests fail or succeed on a flaky connection.
 *
 * The store is `useSyncExternalStore`-friendly via `useNetworkOnline`.
 */

import { useSyncExternalStore } from "react";

type Listener = () => void;

const listeners = new Set<Listener>();
let online = true;
/** When we believe we're offline this is the last failure timestamp. */
let lastOfflineAt: number | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;

function emit() {
  for (const l of listeners) l();
}

function subscribe(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function snapshot(): boolean {
  return online;
}

function lastOfflineSnapshot(): number | null {
  return lastOfflineAt;
}

export function isNetworkOnline(): boolean {
  return online;
}

export function useNetworkOnline(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Last time we flipped to offline (ms), or null if currently online / never. */
export function useLastOfflineAt(): number | null {
  return useSyncExternalStore(subscribe, lastOfflineSnapshot, lastOfflineSnapshot);
}

/**
 * Called from the axios response interceptor whenever a request fails
 * with a "network error" (no HTTP status). Flipping online → offline
 * starts the periodic ping so we'll auto-recover the moment the
 * connection comes back.
 */
export function reportNetworkError(): void {
  if (!online) return;
  online = false;
  lastOfflineAt = Date.now();
  startPingLoop();
  emit();
}

/** Called from the axios success interceptor on any non-network response. */
export function reportNetworkOk(): void {
  if (online) return;
  online = true;
  stopPingLoop();
  emit();
}

export function getLastOfflineAt(): number | null {
  return lastOfflineAt;
}

function startPingLoop() {
  if (pingTimer) return;
  pingTimer = setInterval(() => {
    void probe();
  }, 15_000);
}

function stopPingLoop() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

/**
 * Cheap connectivity probe. We don't care about the response body —
 * any reachable HTTP response (even 4xx) means the radio is back up.
 */
async function probe(): Promise<boolean> {
  try {
    const url =
      process.env.EXPO_PUBLIC_NETWORK_PROBE_URL || "https://www.gstatic.com/generate_204";
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(url, { method: "GET", signal: ctrl.signal });
    clearTimeout(timeout);
    if (res) {
      reportNetworkOk();
      return true;
    }
  } catch {
    /* still offline */
  }
  return false;
}

/** One-shot probe for Retry CTAs — resolves true when back online. */
export async function probeNow(): Promise<boolean> {
  if (online) return true;
  return probe();
}
