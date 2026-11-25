/**
 * Sentry for React Native — set EXPO_PUBLIC_SENTRY_DSN in `.env` (local dev client) or EAS env to enable.
 * Native crash capture + dSYM/source map upload come from the
 * `@sentry/react-native/expo` config plugin (needs SENTRY_AUTH_TOKEN at build time).
 */
import * as Sentry from "@sentry/react-native";
import {
  setLiveLessonCrashContextSink,
  setLiveLessonCrashBreadcrumbSink,
} from "../features/calling/liveLessonCrashContext";

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
const environment = process.env.EXPO_PUBLIC_APP_ENV || (__DEV__ ? "development" : "production");
const isProd = environment === "production";

let enabled = false;

export function initMobileSentry(): void {
  if (!dsn || enabled) return;

  try {
    // Build 109 ASC crash: TurboModule void invocation aborted ~1s after open.
    // Keep Sentry lean on first paint — no mobile replay / profiling until launch is stable.
    Sentry.init({
      dsn,
      environment,
      sendDefaultPii: false,
      enableLogs: true,
      tracesSampleRate: isProd ? 0.2 : 1.0,
      profilesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      integrations: [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],
      beforeSend(event) {
        try {
          const LogRocket = require("@logrocket/react-native");
          const sessionUrl =
            typeof LogRocket?.sessionURL === "string" ? LogRocket.sessionURL : null;
          if (sessionUrl) {
            event.extra = { ...event.extra, LogRocket: sessionUrl };
          }
        } catch {
          // LogRocket optional.
        }
        return event;
      },
    });
  } catch (err) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[Sentry] init failed:", err);
    }
    return;
  }

  enabled = true;

  setLiveLessonCrashContextSink((ctx) => {
    Sentry.setContext("live_lesson", ctx);
    Sentry.setTag("live_lesson", ctx ? "active" : null);
    Sentry.setTag("lesson_id", ctx?.lessonId ?? null);
    // The admin console and API tag lessons as session_id; keep lesson_id for older dashboards.
    Sentry.setTag("session_id", ctx?.lessonId ?? null);
    Sentry.setTag("pc_generation", ctx?.pcGeneration != null ? String(ctx.pcGeneration) : null);
    Sentry.setTag("recovery_trigger", ctx?.recoveryTrigger ?? null);
    Sentry.setTag("media", ctx?.media ?? null);
  });

  setLiveLessonCrashBreadcrumbSink((entry) => {
    Sentry.addBreadcrumb({
      category: entry.category,
      message: entry.message,
      level: "info",
      data: entry.data,
    });
  });
}

export function identifySentryUser(user: Record<string, unknown>): void {
  if (!enabled) return;
  const id = user._id ?? user.id;
  const accountType = typeof user.account_type === "string" ? user.account_type : undefined;
  Sentry.setUser({
    id: id != null ? String(id) : undefined,
    account_type: accountType,
  } as Sentry.User);
  // A tag (not just a user field) so issues can be filtered with `account_type:trainee`, as on web/API.
  Sentry.setTag("account_type", accountType ?? null);
}

export function clearSentryUser(): void {
  if (!enabled) return;
  Sentry.setUser(null);
  Sentry.setTag("account_type", null);
}

/** Current screen: a tag on every later event plus a navigation breadcrumb. */
export function setSentryScreen(name: string | undefined): void {
  if (!enabled || !name) return;
  Sentry.setTag("screen", name);
  Sentry.addBreadcrumb({ category: "navigation", message: name, level: "info" });
}

/** Report a render error caught by an error boundary (they swallow errors before Sentry sees them). */
export function captureRenderError(error: Error, componentStack?: string | null): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setTag("handled", "error_boundary");
    if (componentStack) scope.setContext("react", { componentStack: componentStack.slice(0, 4000) });
    Sentry.captureException(error);
  });
}

export type ApiFailureInfo = {
  method: string;
  url: string;
  status?: number;
  requestId?: string;
  message?: string;
};

/** Collapse ids so every `/trainer/64ab…` failure lands in one Sentry issue. */
function templatePath(url: string): string {
  const path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  return path.replace(/[a-f0-9]{24}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n");
}

/**
 * A failed API call. Always a breadcrumb (so a later crash shows what the app had just tried);
 * 5xx responses are also reported as their own issue. No request/response bodies are attached.
 */
export function recordApiFailure(info: ApiFailureInfo): void {
  if (!enabled) return;
  const path = templatePath(info.url);
  Sentry.addBreadcrumb({
    category: "api",
    level: "error",
    message: `${info.method} ${path} -> ${info.status ?? "no response"}`,
    data: { status: info.status, request_id: info.requestId },
  });
  if (!info.status || info.status < 500) return;
  Sentry.withScope((scope) => {
    scope.setTag("api_status", String(info.status));
    if (info.requestId) scope.setTag("request_id", info.requestId);
    scope.setFingerprint(["api-5xx", info.method, path, String(info.status)]);
    scope.setContext("api", { method: info.method, path, status: info.status, message: info.message?.slice(0, 200) });
    Sentry.captureException(new Error(`API ${info.status}: ${info.method} ${path}`));
  });
}

export type RecordingFailureInfo = {
  stage:
    | "native_unavailable"
    | "native_start"
    | "native_stop"
    | "fallback_no_frames"
    | "audio_prepare"
    | "no_audio_upload";
  message?: string;
  code?: string;
  data?: Record<string, unknown>;
};

let recordingFailureSink: ((info: RecordingFailureInfo) => void) | null = null;

/** Lets the recording event log mirror failures without sentry.ts importing the API layer. */
export function setRecordingFailureSink(sink: ((info: RecordingFailureInfo) => void) | null): void {
  recordingFailureSink = sink;
}

/** A lesson-recording failure the UI only shows as a generic alert. Grouped by stage + native code. */
export function recordRecordingFailure(info: RecordingFailureInfo): void {
  try {
    recordingFailureSink?.(info);
  } catch {
    /* logging must never affect the lesson */
  }
  if (!enabled) return;
  Sentry.addBreadcrumb({
    category: "recording",
    level: "error",
    message: `${info.stage}${info.code ? ` (${info.code})` : ""}`,
    data: info.data,
  });
  Sentry.withScope((scope) => {
    scope.setTag("recording_stage", info.stage);
    if (info.code) scope.setTag("recording_native_code", info.code);
    scope.setFingerprint(["recording-failure", info.stage, info.code ?? ""]);
    scope.setContext("recording", { ...info.data, message: info.message?.slice(0, 300) });
    Sentry.captureException(new Error(`Recording ${info.stage}: ${info.message ?? "failed"}`));
  });
}

/** Wraps the root so touch breadcrumbs, profiling and the error boundary are attached. */
export function wrapWithSentry<P extends Record<string, unknown>>(
  App: React.ComponentType<P>
): React.ComponentType<P> {
  return dsn ? (Sentry.wrap(App) as React.ComponentType<P>) : App;
}
