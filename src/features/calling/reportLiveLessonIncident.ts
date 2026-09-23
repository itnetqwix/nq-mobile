import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { reportOpsEvent } from "../ops/opsEventsApi";
import { getActiveCallLesson } from "./callRejoinStore";
import { getLiveLessonCrashContext } from "./liveLessonCrashContext";
import {
  liveLessonIncidentCorrelation,
  liveLessonIncidentTitle,
  type LiveLessonIncidentReason,
} from "./liveLessonIncident";

export type { LiveLessonIncidentReason } from "./liveLessonIncident";
export { liveLessonIncidentCorrelation, liveLessonIncidentTitle };

type SocketLike = {
  connected?: boolean;
  emit?: (event: string, payload: unknown) => void;
};

const recent = new Map<string, number>();
const DEDUPE_MS = 8_000;

function clientSnapshot() {
  return {
    platform: Platform.OS,
    os: Device.osVersion ?? null,
    model: Device.modelName ?? null,
    appVersion: Constants.expoConfig?.version ?? null,
    nativeBuild:
      (Constants as { nativeBuildVersion?: string }).nativeBuildVersion ?? null,
  };
}

/** Record a mid-lesson crash or unexpected drop so admin ops/audit can see it. */
export function reportLiveLessonIncident(input: {
  sessionId: string;
  reason: LiveLessonIncidentReason;
  message: string;
  role?: string;
  socket?: SocketLike | null;
  /** Optional override; otherwise reads liveLessonCrashContext (+ heartbeat). */
  context?: Record<string, unknown> | null;
}): void {
  const sessionId = String(input.sessionId || "").trim();
  if (!sessionId) return;

  const key = `${sessionId}:${input.reason}`;
  const now = Date.now();
  const last = recent.get(key) ?? 0;
  if (now - last < DEDUPE_MS) return;
  recent.set(key, now);

  const title = liveLessonIncidentTitle(input.reason);
  const client = clientSnapshot();
  const crashCtx = {
    ...getLiveLessonCrashContext(),
    ...(input.context ?? {}),
  };
  const summary = [
    input.message,
    client.platform ? `platform=${client.platform}` : "",
    client.model ? `device=${client.model}` : "",
    client.nativeBuild ? `build=${client.nativeBuild}` : "",
    crashCtx.recordingLive ? "recording=1" : "",
    typeof crashCtx.clipCount === "number" ? `clips=${crashCtx.clipCount}` : "",
    typeof crashCtx.pcGeneration === "number"
      ? `pcGen=${crashCtx.pcGeneration}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 500);

  reportOpsEvent({
    event_type: "CLIENT_CALL_ERROR",
    category: "call",
    severity: "error",
    session_id: sessionId,
    title,
    summary,
    payload: {
      reason: input.reason,
      message: input.message.slice(0, 500),
      role: input.role ?? null,
      ...client,
      ...crashCtx,
    },
    correlation_id: liveLessonIncidentCorrelation(sessionId, input.reason, now),
  });

  const socket = input.socket;
  if (socket?.connected && typeof socket.emit === "function") {
    try {
      socket.emit("CLIENT_LESSON_ACTION", {
        sessionId,
        role: input.role,
        lessonAction: {
          action: "app_crash",
          reason: input.reason,
          error: input.message.slice(0, 300),
          at: now,
          client: "native",
          ...client,
          ...crashCtx,
        },
      });
    } catch {
      /* socket emit is best-effort; HTTP report is the admin record */
    }
  }
}

let crashHandlerInstalled = false;

/** Fatal JS errors during a live lesson never reach the error boundary. */
export function installLiveLessonCrashReporter(): void {
  if (crashHandlerInstalled) return;
  const utils = (global as { ErrorUtils?: { getGlobalHandler?: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler?: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (!utils?.setGlobalHandler) return;
  crashHandlerInstalled = true;
  const previous = utils.getGlobalHandler?.();
  utils.setGlobalHandler((error, fatal) => {
    if (fatal !== false) reportActiveLessonJsCrash(error);
    previous?.(error, fatal);
  });
}

/** JS exception while a lesson is on screen. */
export function reportActiveLessonJsCrash(error: unknown): void {
  const lesson = getActiveCallLesson();
  if (!lesson) return;
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error || "Unknown error");
  reportLiveLessonIncident({
    sessionId: lesson.lessonId,
    reason: "js_crash",
    message,
  });
}
