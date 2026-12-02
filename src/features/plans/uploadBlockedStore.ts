import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * "An upload was just rejected for lack of space" — in memory only, per user, for a short window.
 * It turns on the urgent upload-blocked card on the locker screen right after the rejection and
 * lets it expire on its own; nothing is persisted so it can never haunt a later session.
 */
export const UPLOAD_BLOCKED_WINDOW_MS = 10 * 60 * 1000;

let state: { userId: string; at: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markUploadBlocked(userId: string, now: number = Date.now()): void {
  state = { userId, at: now };
  emit();
}

export function clearUploadBlocked(): void {
  state = null;
  emit();
}

export function isUploadBlocked(userId: string | null, now: number = Date.now()): boolean {
  return !!state && !!userId && state.userId === userId && now - state.at < UPLOAD_BLOCKED_WINDOW_MS;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => state;

/** Re-renders when the flag is set/cleared and again when the window runs out. */
export function useUploadBlocked(userId: string | null): boolean {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!s) return;
    const left = UPLOAD_BLOCKED_WINDOW_MS - (Date.now() - s.at);
    if (left <= 0) return;
    const timer = setTimeout(() => tick((n) => n + 1), left + 50);
    return () => clearTimeout(timer);
  }, [s]);
  return isUploadBlocked(userId);
}
