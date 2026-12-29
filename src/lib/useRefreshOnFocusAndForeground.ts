import { useCallback, useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

export const REFRESH_MIN_INTERVAL_MS = 30_000;

/** Throttle: refresh only when the last one was at least `minMs` ago (or the clock went backwards). */
export function shouldRefresh(now: number, lastAt: number, minMs = REFRESH_MIN_INTERVAL_MS): boolean {
  return !Number.isFinite(lastAt) || now < lastAt || now - lastAt >= minMs;
}

/** True when the app has just come back from the background. */
export function cameToForeground(prev: AppStateStatus, next: AppStateStatus): boolean {
  return next === "active" && (prev === "background" || prev === "inactive");
}

/**
 * Calls `refresh` when the screen regains focus and when the app returns to the foreground, at most
 * once per 30 s. The plan can change outside the app (web checkout, another device), and the first
 * paint on mount already has fresh data, so mounting itself does not count.
 */
export function useRefreshOnFocusAndForeground(refresh: () => void, minMs = REFRESH_MIN_INTERVAL_MS) {
  const navigation = useNavigation();
  const lastAt = useRef(Date.now());
  const latest = useRef(refresh);
  latest.current = refresh;

  const run = useCallback(() => {
    const now = Date.now();
    if (!shouldRefresh(now, lastAt.current, minMs)) return;
    lastAt.current = now;
    latest.current();
  }, [minMs]);

  useFocusEffect(run);

  useEffect(() => {
    let prev = (AppState.currentState ?? "active") as AppStateStatus;
    const sub = AppState.addEventListener("change", (next) => {
      const was = prev;
      prev = next;
      // Only the visible screen refreshes; the others catch up when focused.
      if (cameToForeground(was, next) && navigation.isFocused()) run();
    });
    return () => sub.remove();
  }, [navigation, run]);
}
