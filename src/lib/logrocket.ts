import { Platform } from "react-native";
import LogRocket from "@logrocket/react-native";

export const LOGROCKET_SESSION_HEADER = "X-LogRocket-URL";
const DEFAULT_APP_ID = "kzg9vc/netqwix";

type LogRocketUser = {
  _id?: string;
  id?: string;
  email?: string;
  fullname?: string;
  fullName?: string;
  account_type?: string;
  accountType?: string;
};

function readAppId(): string {
  return (process.env.EXPO_PUBLIC_LOGROCKET_APP_ID ?? DEFAULT_APP_ID)
    .replace(/^["']|["']$/g, "")
    .trim();
}

function lr(): typeof LogRocket | null {
  try {
    return LogRocket;
  } catch {
    return null;
  }
}

function shouldInitLogRocket(): boolean {
  // Privacy (App Review 5.1.1/5.1.2): session replay is opt-in per build. Production and
  // TestFlight builds never set this to "1", so LogRocket stays off for end users.
  if (process.env.EXPO_PUBLIC_LOGROCKET_ENABLED !== "1") return false;
  // Dev clients already push heap hard (Metro, WebRTC, dual clips). LogRocket's
  // Android view scanner repeatedly OOM'd at 256MB — keep it off unless opted in.
  if (__DEV__ && process.env.EXPO_PUBLIC_LOGROCKET_IN_DEV !== "1") return false;
  // TestFlight / staging: off unless explicitly enabled (native init ran during
  // build 109 launch crash window; keep the first paint free of session replay).
  if (
    process.env.EXPO_PUBLIC_APP_ENV === "staging" &&
    process.env.EXPO_PUBLIC_LOGROCKET_ENABLED !== "1"
  ) {
    return false;
  }
  return true;
}

/**
 * Session replay via `@logrocket/react-native` (Expo plugin in app.json).
 * Requires a dev/production build — not Expo Go.
 */
export function initMobileLogRocket(): void {
  const appId = readAppId();
  if (!appId || !shouldInitLogRocket()) {
    if (__DEV__ && process.env.EXPO_PUBLIC_LOGROCKET_ENABLED !== "0") {
      // eslint-disable-next-line no-console
      console.log(
        "[LogRocket] skipped in __DEV__ (set EXPO_PUBLIC_LOGROCKET_IN_DEV=1 to enable)"
      );
    }
    return;
  }

  try {
    LogRocket.init(appId, {
      ...(Platform.OS === "android"
        ? {
            // View capture walks the native tree onPreDraw (LogRocket ViewUtil).
            // With SurfaceViews / call UI that exhausted the Android heap → crash.
            viewScanningEnabled: false,
            viewCaptureAdditionalWireframeDuration: 0,
            enableViewCaptureV2: false,
          }
        : {}),
    });
  } catch (err) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[LogRocket] init failed:", err);
    }
  }
}

/**
 * Pause LogRocket's screen capture while a lesson is live (iOS). It snapshots the native
 * view tree on top of WebRTC, ReplayKit, Sentry replay and two clip players — three screen
 * capturers in the same seconds the app crashed — and logged "acceptance task queue has
 * reached maximum size" mid-lesson. Console/network/crash capture keeps running.
 */
export function setLogRocketLiveLessonActive(active: boolean): void {
  if (Platform.OS !== "ios" || !shouldInitLogRocket()) return;
  try {
    if (active) LogRocket.pauseViewCapture();
    else LogRocket.unpauseViewCapture();
  } catch {
    // SDK not ready; replay is a diagnostic aid, never worth breaking a lesson.
  }
}

/** Best-effort session URL for correlating API logs with a replay. */
export function getLogRocketSessionUrlSync(): string | null {
  const client = lr();
  if (!client) return null;
  const sync = (client as { sessionURL?: string | null }).sessionURL;
  return typeof sync === "string" && sync.trim() ? sync.trim() : null;
}

export function resolveLogRocketSessionUrl(
  timeoutMs = 120
): Promise<string | null> {
  const sync = getLogRocketSessionUrlSync();
  if (sync) return Promise.resolve(sync);

  const client = lr();
  if (!client || typeof client.getSessionURL !== "function") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (url: string | null) => {
      if (settled) return;
      settled = true;
      resolve(url);
    };
    try {
      client.getSessionURL((url: string) => {
        finish(typeof url === "string" && url.trim() ? url.trim() : null);
      });
    } catch {
      finish(null);
      return;
    }
    setTimeout(() => finish(getLogRocketSessionUrlSync()), timeoutMs);
  });
}

export function identifyLogRocketUser(user: LogRocketUser | null | undefined): void {
  const client = lr();
  if (!client || !user) return;

  const userId = String(user._id ?? user.id ?? "").trim();
  if (!userId) return;

  try {
    const traits: Record<string, string> = {};
    if (user.email) traits.email = String(user.email);
    const name = String(user.fullname ?? user.fullName ?? "").trim();
    if (name) traits.name = name;
    const accountType = String(user.account_type ?? user.accountType ?? "").trim();
    if (accountType) traits.accountType = accountType;
    client.identify(userId, traits);
  } catch {
    // SDK not ready yet on cold start.
  }
}

export function clearLogRocketUser(): void {
  const client = lr();
  if (!client) return;
  try {
    client.identify(null as unknown as string);
  } catch {
    // ignore
  }
}

export async function attachLogRocketSessionHeader(
  headers: Record<string, unknown>
): Promise<void> {
  if (!shouldInitLogRocket()) return;
  const sessionUrl = await resolveLogRocketSessionUrl();
  if (sessionUrl) {
    headers[LOGROCKET_SESSION_HEADER] = sessionUrl;
  }
}
