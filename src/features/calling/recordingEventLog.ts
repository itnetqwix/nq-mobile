import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { setRecordingFailureSink, type RecordingFailureInfo } from "../../lib/sentry";

/**
 * Admin-visible trail of what the recorder did on this device (nq-admin →
 * Lesson → Recording). Best-effort and off the recording path: calls return
 * immediately, nothing is awaited, every failure is swallowed.
 */
export type RecordingLogPhase = "consent" | "capture" | "upload" | "finalize";
export type RecordingLogLevel = "info" | "warn" | "error";

type QueuedEvent = {
  code: string;
  phase: RecordingLogPhase;
  level: RecordingLogLevel;
  message: string;
  detail?: Record<string, unknown>;
  take_id?: string | null;
  at: string;
};

const MAX_QUEUE = 100;
const BATCH = 50;
const FLUSH_MS = 2000;

let sessionId: string | null = null;
let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let netUnsub: (() => void) | null = null;
let lastOnline: boolean | null = null;

function safeCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 48) || "event";
}

function flush(): void {
  timer = null;
  if (!sessionId || !queue.length) return;
  const sessions = sessionId;
  const events = queue.slice(0, BATCH);
  queue = queue.slice(BATCH);
  try {
    void apiClient
      .post(API_ROUTES.report.sessionRecordingLog, {
        sessions,
        platform: Platform.OS,
        events,
      })
      .catch(() => undefined);
  } catch {
    /* never break the lesson */
  }
  if (queue.length) schedule();
}

function schedule(immediate = false): void {
  if (timer) {
    if (!immediate) return;
    clearTimeout(timer);
  }
  timer = setTimeout(flush, immediate ? 0 : FLUSH_MS);
}

/** Called by the recording hook once per lesson; null on leave. */
export function setRecordingLogSession(id: string | null): void {
  if (id === sessionId) return;
  if (sessionId && queue.length) flush();
  sessionId = id;
  queue = [];
  if (id && !netUnsub) {
    lastOnline = null;
    try {
      netUnsub = NetInfo.addEventListener((state) => {
        const online = state.isConnected !== false && state.isInternetReachable !== false;
        if (lastOnline !== null && online !== lastOnline) {
          logRecordingEvent({
            code: online ? "network_online" : "network_offline",
            phase: "upload",
            level: online ? "info" : "warn",
            message: online ? "Device back online" : "Device went offline while the lesson was open",
            detail: { type: state.type },
          });
        }
        lastOnline = online;
      });
    } catch {
      netUnsub = null;
    }
  } else if (!id && netUnsub) {
    try {
      netUnsub();
    } catch {
      /* ignore */
    }
    netUnsub = null;
  }
}

export function logRecordingEvent(e: Omit<QueuedEvent, "at">): void {
  try {
    if (!sessionId) return;
    if (queue.length >= MAX_QUEUE) queue.shift();
    queue.push({ ...e, code: safeCode(e.code), at: new Date().toISOString() });
    // Errors go out at once: the app may be about to be killed or backgrounded.
    schedule(e.level === "error");
  } catch {
    /* never break the lesson */
  }
}

const STAGE_PHASE: Record<RecordingFailureInfo["stage"], RecordingLogPhase> = {
  native_unavailable: "capture",
  native_start: "capture",
  audio_prepare: "capture",
  native_stop: "finalize",
  fallback_no_frames: "finalize",
  no_audio_upload: "finalize",
};

// Every failure the app already reports to Sentry is mirrored into the admin log.
setRecordingFailureSink((info) => {
  logRecordingEvent({
    code: info.stage,
    phase: STAGE_PHASE[info.stage] ?? "capture",
    // "no audio" still saves the take, so it's a warning rather than an error.
    level: info.stage === "no_audio_upload" ? "warn" : "error",
    message: `${info.stage.replace(/_/g, " ")}${info.message ? `: ${info.message.slice(0, 160)}` : ""}`,
    detail: { ...info.data, native_code: info.code },
  });
});
