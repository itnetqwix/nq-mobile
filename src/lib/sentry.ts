/**
 * Sentry for React Native — set EXPO_PUBLIC_SENTRY_DSN (EAS env) to enable.
 * Native crash capture + dSYM/source map upload come from the
 * `@sentry/react-native/expo` config plugin (needs SENTRY_AUTH_TOKEN at build time).
 */
import * as Sentry from "@sentry/react-native";
import { setLiveLessonCrashContextSink } from "../features/calling/liveLessonCrashContext";

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
const environment = process.env.EXPO_PUBLIC_APP_ENV || (__DEV__ ? "development" : "production");
const isProd = environment === "production";

let enabled = false;

export function initMobileSentry(): void {
  if (!dsn || enabled) return;
  enabled = true;

  Sentry.init({
    dsn,
    environment,
    sendDefaultPii: false,
    enableLogs: true,
    tracesSampleRate: isProd ? 0.2 : 1.0,
    profilesSampleRate: isProd ? 0.2 : 1.0,
    // Masked by default — lesson video/chat stays out of replays.
    replaysSessionSampleRate: isProd ? 0.05 : 0,
    replaysOnErrorSampleRate: 1.0,
    integrations: [
      Sentry.mobileReplayIntegration({
        maskAllText: true,
        maskAllImages: true,
        maskAllVectors: true,
      }),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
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

  setLiveLessonCrashContextSink((ctx) => {
    Sentry.setContext("live_lesson", ctx);
    Sentry.setTag("live_lesson", ctx ? "active" : null);
    Sentry.setTag("lesson_id", ctx?.lessonId ?? null);
    // The admin console and API tag lessons as session_id; keep lesson_id for older dashboards.
    Sentry.setTag("session_id", ctx?.lessonId ?? null);
    Sentry.setTag("pc_generation", ctx?.pcGeneration != null ? String(ctx.pcGeneration) : null);
    Sentry.setTag("recovery_trigger", ctx?.recoveryTrigger ?? null);
  });
}

export function identifySentryUser(user: Record<string, unknown>): void {
  if (!enabled) return;
  const id = user._id ?? user.id;
  Sentry.setUser({
    id: id != null ? String(id) : undefined,
    account_type: typeof user.account_type === "string" ? user.account_type : undefined,
  } as Sentry.User);
}

export function clearSentryUser(): void {
  if (enabled) Sentry.setUser(null);
}

/** Wraps the root so touch breadcrumbs, profiling and the error boundary are attached. */
export function wrapWithSentry<P extends Record<string, unknown>>(
  App: React.ComponentType<P>
): React.ComponentType<P> {
  return dsn ? (Sentry.wrap(App) as React.ComponentType<P>) : App;
}
