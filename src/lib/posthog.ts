import PostHog from "posthog-react-native";
import { anonymousId } from "./analytics";
import { shouldRecord } from "./posthogPolicy";

/**
 * Product analytics, screen views, app lifecycle (installed/opened/backgrounded) and session
 * replay via `posthog-react-native` + `@posthog/react-native-plugin` (native; needs a dev or
 * production build, not Expo Go).
 *
 * Named funnel events still go through `track()` -> backend -> PostHog, so they are not
 * captured here (no double counting).
 *
 * Off unless EXPO_PUBLIC_POSTHOG_KEY is set (production profile only), and off in __DEV__ unless
 * EXPO_PUBLIC_POSTHOG_IN_DEV=1. EXPO_PUBLIC_POSTHOG_REPLAY=0 keeps analytics but turns replay off.
 */
const KEY = (process.env.EXPO_PUBLIC_POSTHOG_KEY ?? "").trim();
const HOST = (process.env.EXPO_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").trim();
const REPLAY = process.env.EXPO_PUBLIC_POSTHOG_REPLAY !== "0";

let client: PostHog | null = null;
let starting = false;
// Launch order is not guaranteed (navigation can be ready before init), so remember the latest state.
let screen: string | null = null;
let lessonActive = false;
let userId: string | null = null;
let accountType: string | null = null;
let identified = false;
let recording: boolean | null = null;

const enabled = () => !!KEY && (!__DEV__ || process.env.EXPO_PUBLIC_POSTHOG_IN_DEV === "1");

/** Replay is diagnostic, never worth breaking the app. */
const quiet = (p: Promise<unknown> | undefined) => void p?.catch(() => undefined);

function syncRecording(): void {
  if (!client || !REPLAY) return;
  const want = shouldRecord({ lessonActive, screen });
  if (recording === want) return;
  recording = want;
  quiet(want ? client.startSessionRecording(true) : client.stopSessionRecording());
}

function syncIdentity(): void {
  if (!client) return;
  if (userId) {
    client.identify(userId, accountType ? { account_type: accountType } : undefined);
    identified = true;
  } else if (identified) {
    client.reset();
    identified = false;
  }
}

export async function initMobilePostHog(): Promise<void> {
  if (client || starting || !enabled()) return;
  starting = true;
  try {
    const distinctId = await anonymousId();
    client = new PostHog(KEY, {
      host: HOST,
      bootstrap: { distinctId },
      personProfiles: "identified_only",
      captureAppLifecycleEvents: true,
      // Uncaught JS errors, unhandled rejections, and native crashes -> PostHog Error tracking.
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
          nativeCrashes: true,
          androidNdkCrashes: true,
          console: false,
        },
      },
      enableSessionReplay: REPLAY,
      sessionReplayConfig: {
        // Text inputs, images (profile photos, uploaded clips) and system pickers stay masked.
        maskAllTextInputs: true,
        maskAllImages: true,
        maskAllSandboxedViews: true,
        // Console logs and request telemetry can carry tokens and personal data.
        captureLog: false,
        captureNetworkTelemetry: false,
        // The Android heap has OOM'd under screen capture before (session replay is off in store builds); capture smaller.
        screenshotScale: 0.5,
      },
    });
    client.register({ app: "mobile" });
    syncIdentity();
    if (screen) quiet(client.screen(screen));
    syncRecording();
  } catch {
    client = null;
  } finally {
    starting = false;
  }
}

export function trackMobileScreen(name: string | undefined): void {
  if (!name || name === screen) return;
  screen = name;
  if (client) quiet(client.screen(name));
  syncRecording();
}

/** Pause replay while a lesson is live (WebRTC + ReplayKit + two clip players are already heavy). */
export function setPostHogLiveLessonActive(active: boolean): void {
  lessonActive = active;
  syncRecording();
}

/** Only the id and account type are sent, never email or name. */
export function identifyPostHogUser(user: Record<string, unknown> | null | undefined): void {
  const id = user?._id ?? user?.id;
  const type = user?.account_type ?? user?.accountType;
  userId = id ? String(id) : null;
  accountType = type ? String(type) : null;
  syncIdentity();
}

export function resetPostHogUser(): void {
  userId = null;
  accountType = null;
  syncIdentity();
}

/** Report a handled exception (ErrorBoundary, 5xx API error) to PostHog Error tracking. */
export function capturePostHogException(
  error: unknown,
  properties?: Record<string, string | number | boolean | null | undefined>
): void {
  if (!client) return;
  try {
    const clean: Record<string, string | number | boolean | null> = {};
    if (properties) {
      for (const [k, v] of Object.entries(properties)) {
        if (v !== undefined) clean[k] = v;
      }
    }
    client.captureException(error, Object.keys(clean).length ? clean : undefined);
  } catch {
    /* optional telemetry */
  }
}

/** Propagates PostHog distinct/session ids to Express so server events, errors & AI traces link to mobile replay. */
export function getPostHogTracingHeaders(): Record<string, string> {
  if (!client) return {};
  try {
    const out: Record<string, string> = {};
    const distinctId = client.getDistinctId?.();
    if (distinctId) out["X-POSTHOG-DISTINCT-ID"] = String(distinctId);
    const sessionId = client.getSessionId?.();
    if (sessionId) out["X-POSTHOG-SESSION-ID"] = String(sessionId);
    return out;
  } catch {
    return {};
  }
}
