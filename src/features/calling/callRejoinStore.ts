import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  clearLiveLessonCrashContext,
  getLiveLessonCrashContext,
  setLiveLessonCrashContext,
  type LiveLessonCrashContext,
} from "./liveLessonCrashContext";

const STORAGE_KEY = "@netqwix:call.lastInterruptedSession";
const HEARTBEAT_KEY = "@netqwix:call.activeHeartbeat";
/** Covers the longest lesson plus extensions; the server join-readiness check refuses ended sessions. */
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 15 * 1000;

export type LastInterruptedSession = {
  lessonId: string;
  partnerName?: string;
  endedReason?: "drop" | "network" | "unknown";
  endedAt: number;
};

type HeartbeatRecord = {
  lessonId: string;
  partnerName?: string;
  updatedAt: number;
  context?: LiveLessonCrashContext;
};

let stopActiveHeartbeat: (() => void) | null = null;
let state: LastInterruptedSession | null = null;
const listeners = new Set<() => void>();
const activeLessonListeners = new Set<() => void>();
let activeLesson: { lessonId: string; partnerName?: string } | null = null;

function notify() {
  for (const cb of listeners) cb();
}

function notifyActiveLesson() {
  for (const cb of activeLessonListeners) cb();
}

/** Exposed for tests. */
export const REJOIN_STALE_AFTER_MS = STALE_AFTER_MS;

/**
 * Tiny in-memory + AsyncStorage store for the "your call just dropped"
 * banner. We persist so a fresh app launch can still surface the rejoin
 * banner if the drop happened seconds earlier (e.g. crash, OS kill).
 *
 * Stored values are evicted automatically after 3 hours — beyond
 * that, a rejoin would be too stale to feel relevant.
 *
 * `lastInterruptedSession` alone only gets written from JS-level teardown
 * (ICE failure while the app is still alive) — a true OS force-kill never
 * runs that code. `activeHeartbeat` covers that case: while a call is live,
 * a small record is rewritten to disk every 15s and cleared on any graceful
 * exit. If we find a heartbeat on boot that was never cleared, the app died
 * mid-call — promote it into a rejoin record.
 */
export async function bootstrapCallRejoinStore() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LastInterruptedSession | null;
      if (
        parsed &&
        typeof parsed.lessonId === "string" &&
        Date.now() - (parsed.endedAt ?? 0) < STALE_AFTER_MS
      ) {
        state = parsed;
        notify();
        await AsyncStorage.removeItem(HEARTBEAT_KEY);
        return;
      }
      await AsyncStorage.removeItem(STORAGE_KEY);
    }

    const heartbeatRaw = await AsyncStorage.getItem(HEARTBEAT_KEY);
    if (!heartbeatRaw) return;
    const heartbeat = JSON.parse(heartbeatRaw) as HeartbeatRecord | null;
    await AsyncStorage.removeItem(HEARTBEAT_KEY);
    if (!heartbeat) return;
    const ageMs = Date.now() - (heartbeat.updatedAt ?? 0);
    // A heartbeat older than 2 minutes on a cold start is almost always a
    // leftover from post-call (lesson already over). Real mid-call kills
    // rewrite every 15s, so age is small.
    const HEARTBEAT_CRASH_MAX_AGE_MS = 2 * 60 * 1000;
    if (
      heartbeat &&
      typeof heartbeat.lessonId === "string" &&
      ageMs >= 0 &&
      ageMs < HEARTBEAT_CRASH_MAX_AGE_MS
    ) {
      setLastInterruptedSession({
        lessonId: heartbeat.lessonId,
        partnerName: heartbeat.partnerName,
        endedReason: "unknown",
        endedAt: heartbeat.updatedAt,
      });
      try {
        const { reportLiveLessonIncident } = require("./reportLiveLessonIncident");
        reportLiveLessonIncident({
          sessionId: heartbeat.lessonId,
          reason: "process_killed",
          message:
            "App process died during a live lesson (heartbeat left behind — crash or force-close)",
          context: heartbeat.context ?? null,
        });
      } catch {
        /* next launch must still show the rejoin banner if telemetry fails */
      }
    }
  } catch {
    /* noop */
  }
}

/**
 * Call once a live lesson is actually connected; call the returned stop
 * function on any graceful exit (call ended, screen unmounted). Left
 * running = the app died mid-call, detected on next launch by
 * `bootstrapCallRejoinStore`.
 */
/** Live lesson currently on screen. Used to attach a crash to the right session. */
export function getActiveCallLesson(): { lessonId: string; partnerName?: string } | null {
  return activeLesson;
}

function subscribeActiveLesson(cb: () => void) {
  activeLessonListeners.add(cb);
  return () => activeLessonListeners.delete(cb);
}

function getActiveLessonSnapshot() {
  return activeLesson;
}

/** Lets background bridges pause work while a live lesson owns the device. */
export function useActiveCallLesson(): {
  lessonId: string;
  partnerName?: string;
} | null {
  return useSyncExternalStore(
    subscribeActiveLesson,
    getActiveLessonSnapshot,
    getActiveLessonSnapshot
  );
}

/** Lesson timer ended or post-call started — do not leave a heartbeat for the next launch. */
export function stopCallHeartbeat(): void {
  stopActiveHeartbeat?.();
}

export function startCallHeartbeat(lessonId: string, partnerName?: string) {
  stopActiveHeartbeat?.();
  let stopped = false;
  /**
   * AsyncStorage writes can outlive the screen that started them. Serialize
   * writes so graceful cleanup removes the heartbeat after the last write,
   * instead of allowing an in-flight write to resurrect it after removeItem.
   */
  let writeQueue = Promise.resolve();
  activeLesson = { lessonId, partnerName };
  notifyActiveLesson();
  setLiveLessonCrashContext({ lessonId });
  const write = () => {
    if (stopped) return;
    const record: HeartbeatRecord = {
      lessonId,
      partnerName,
      updatedAt: Date.now(),
      context: getLiveLessonCrashContext(),
    };
    writeQueue = writeQueue
      .then(() => {
        if (stopped) return;
        return AsyncStorage.setItem(HEARTBEAT_KEY, JSON.stringify(record));
      })
      .catch(() => {
        /* heartbeat telemetry is best-effort */
      });
  };
  write();
  const interval = setInterval(write, HEARTBEAT_INTERVAL_MS);
  const stop = function stopCallHeartbeatInner() {
    if (stopped) return;
    stopped = true;
    if (stopActiveHeartbeat === stop) stopActiveHeartbeat = null;
    if (activeLesson?.lessonId === lessonId) {
      activeLesson = null;
      notifyActiveLesson();
    }
    clearLiveLessonCrashContext();
    clearInterval(interval);
    writeQueue = writeQueue
      .then(() => AsyncStorage.removeItem(HEARTBEAT_KEY))
      .catch(() => {
        /* cleanup is best-effort */
      });
  };
  stopActiveHeartbeat = stop;
  return stop;
}

export function setLastInterruptedSession(
  value: LastInterruptedSession | null
) {
  state = value;
  if (value) {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value)).catch(() => {});
  } else {
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  }
  notify();
}

export function getLastInterruptedSession(): LastInterruptedSession | null {
  if (!state) return null;
  if (Date.now() - state.endedAt > STALE_AFTER_MS) {
    state = null;
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    return null;
  }
  return state;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot() {
  return state;
}

export function useLastInterruptedSession(): LastInterruptedSession | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
