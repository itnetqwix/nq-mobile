/**
 * Push token registration helpers
 * ─────────────────────────────────────────────────────────────────────────────
 * Wraps the `expo-notifications` token lifecycle for NetQwix:
 *
 *   • `ensureNotificationPermissions()` — request the OS permission once.
 *   • `registerDevicePushToken()` — fetch the device/expo push token and POST
 *     it to the backend so it can fan out lifecycle pushes (instant lesson
 *     accept, peer joined, time warnings, etc.).
 *   • `unregisterDevicePushToken()` — DELETE the token; `signOutThunk` calls it while still signed in.
 *
 * The backend endpoints land in Phase 4b backend work; until they exist the
 * client logs and gracefully no-ops so dev builds don't crash.
 */

import { colorsLight } from "../../theme";

/** OS notification channel accent — stable brand navy (not theme-scoped). */
const NOTIFICATION_LED_COLOR = colorsLight.brandNavy;

import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";

import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { getAccessToken } from "../auth/session/tokenStorage";

const DEVICE_ID_KEY = "nq.push.deviceId.v1";

type PermSnapshot = {
  granted?: boolean;
  status?: string;
  canAskAgain?: boolean;
};

function asPerm(raw: unknown): PermSnapshot {
  return (raw ?? {}) as PermSnapshot;
}

/**
 * Stable per-install id for push-token dedupe on the backend.
 *
 * Do NOT use `Constants.sessionId` — it changes every cold start, so each
 * launch upserted a new `push_token` row and fans out N identical Expo
 * pushes for one event (seen as 10–20 duplicate notifications).
 */
async function getDeviceId(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (existing && existing.length > 8) return existing;
  } catch {
    /* fall through */
  }

  const minted = `nq-${Platform.OS}-${Crypto.randomUUID()}`;
  try {
    await SecureStore.setItemAsync(DEVICE_ID_KEY, minted);
  } catch {
    /* still return minted for this process */
  }
  return minted;
}

export type RegisterTokenPayload = {
  token: string;
  platform: "ios" | "android" | "web";
  deviceId: string;
  /** Expo push token vs raw native (`FCM` / `APNs`). */
  kind: "expo" | "native";
};

/** Surface a friendly status to the caller (Settings can show "push enabled"). */
export type PushPermissionStatus = "granted" | "denied" | "undetermined";

/**
 * Just-in-time permission request.
 *
 * Pass a `reason` so we can decide whether to *ask* now vs. just read
 * the cached status. Callers should pass `reason` only when the user
 * has actually opted in to something that benefits from a push (e.g.
 * tapped "Notify me when slot opens", flipped a reminder switch).
 *
 * Calling this with no `reason` is a read-only check used by Settings.
 */
export async function ensureNotificationPermissions(
  reason?:
    | "booking_reminder"
    | "chat_message"
    | "instant_lesson"
    | "marketing"
    | "session_starting"
): Promise<PushPermissionStatus> {
  /** Simulators don't have push entitlement — bail early so dev builds don't
   *  show a misleading "denied" status. */
  if (!Device.isDevice) return "undetermined";

  const current = asPerm(await Notifications.getPermissionsAsync());
  if (current.granted) return "granted";
  if (
    current.status === "denied" &&
    current.canAskAgain === false
  ) {
    return "denied";
  }
  // Without a reason we never trigger the OS prompt — this is the
  // "settings UI just wants to read state" path.
  if (!reason) {
    return current.status === "denied" ? "denied" : "undetermined";
  }
  const next = asPerm(
    await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    })
  );
  if (next.granted) return "granted";
  return next.status === "denied" ? "denied" : "undetermined";
}

/**
 * High-level helper used by feature code at the moment of opt-in.
 * Returns true when push is now usable (registered or already was).
 *
 *   const ok = await requestPushPermissionForReason("booking_reminder");
 *   if (!ok) showOSSettingsDeepLink();
 */
export async function requestPushPermissionForReason(
  reason: Parameters<typeof ensureNotificationPermissions>[0]
): Promise<boolean> {
  const status = await ensureNotificationPermissions(reason);
  if (status !== "granted") return false;
  const result = await registerDevicePushToken();
  return !!result;
}

/** Android channel setup — must run once before showing any local
 *  notification, otherwise Android silently drops it. */
export async function configureAndroidChannels(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync("default", {
      name: "General",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: NOTIFICATION_LED_COLOR,
    });
    await Notifications.setNotificationChannelAsync("lessons", {
      name: "Lessons",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: NOTIFICATION_LED_COLOR,
    });
    /**
     * One channel per logical category — Android stacks notifications
     * sent to the same channel into a single visual group. The matching
     * iOS-side grouping happens via the `threadId` we send in the push
     * payload (see backend `notificationsService`).
     */
    await Notifications.setNotificationChannelAsync("messages", {
      name: "Messages",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: NOTIFICATION_LED_COLOR,
    });
    await Notifications.setNotificationChannelAsync("bookings", {
      name: "Bookings",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200],
      lightColor: NOTIFICATION_LED_COLOR,
    });
    await Notifications.setNotificationChannelAsync("payments", {
      name: "Payments",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: NOTIFICATION_LED_COLOR,
    });
    await Notifications.setNotificationChannelAsync("marketing", {
      name: "Promos & updates",
      importance: Notifications.AndroidImportance.LOW,
      lightColor: NOTIFICATION_LED_COLOR,
    });
  } catch {
    /** Channel setup is best-effort. */
  }
}

/**
 * Acquire a push token (Expo for managed delivery / native for direct FCM/APNs)
 * and register it with the backend. Safe to call multiple times — the backend
 * is expected to de-dupe by `deviceId`.
 *
 * **Does NOT trigger the OS permission prompt** — callers wanting that should
 * use {@link requestPushPermissionForReason}. This keeps the launch path
 * silent so we only ask after the user explicitly opts in to a notify-able
 * feature.
 */
export type PushRegistryHealth = {
  status: "ok" | "no_permission" | "no_device" | "register_failed" | "unknown";
  kind?: "expo" | "native";
  updatedAt?: number;
  message?: string;
};

let lastPushHealth: PushRegistryHealth = { status: "unknown" };

export function getPushRegistryHealth(): PushRegistryHealth {
  return lastPushHealth;
}

function setPushRegistryHealth(next: PushRegistryHealth) {
  lastPushHealth = next;
}

export async function registerDevicePushToken(): Promise<RegisterTokenPayload | null> {
  if (!Device.isDevice) {
    setPushRegistryHealth({ status: "no_device", updatedAt: Date.now() });
    return null;
  }

  try {
    const perm = asPerm(await Notifications.getPermissionsAsync());
    if (!perm.granted) {
      setPushRegistryHealth({ status: "no_permission", updatedAt: Date.now() });
      return null;
    }
  } catch (err) {
    if (__DEV__) {
      console.warn("[pushTokens] permissions check failed", err);
    }
    setPushRegistryHealth({ status: "no_permission", updatedAt: Date.now() });
    return null;
  }

  await configureAndroidChannels();

  const projectId =
    (Constants?.expoConfig as any)?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;

  let token: string | null = null;
  let kind: "expo" | "native" = "expo";

  try {
    if (projectId) {
      const expoToken = await Notifications.getExpoPushTokenAsync({ projectId });
      token = expoToken.data;
      kind = "expo";
    } else {
      /** No EAS project id (typical for first-time setup) — fall back to the
       *  raw device token. Backend can ship straight to APNs/FCM with this. */
      const native = await Notifications.getDevicePushTokenAsync();
      token = String(native.data);
      kind = "native";
    }
  } catch (err) {
    if (__DEV__) {
      console.warn("[pushTokens] failed to get token", err);
    }
    setPushRegistryHealth({
      status: "register_failed",
      updatedAt: Date.now(),
      message: err instanceof Error ? err.message : "token_failed",
    });
    return null;
  }

  if (!token) {
    setPushRegistryHealth({ status: "register_failed", updatedAt: Date.now() });
    return null;
  }

  const payload: RegisterTokenPayload = {
    token,
    platform: Platform.OS as RegisterTokenPayload["platform"],
    deviceId: await getDeviceId(),
    kind,
  };

  try {
    // Explicit JSON string avoids empty-body Hermes/expo-fetch races on POST
    // (same class as online-availability 400s).
    await apiClient.post(
      API_ROUTES.notifications.registerPushToken,
      JSON.stringify(payload),
      { headers: { "Content-Type": "application/json" } }
    );
    setPushRegistryHealth({
      status: "ok",
      kind: payload.kind,
      updatedAt: Date.now(),
    });
  } catch (err: any) {
    setPushRegistryHealth({
      status: "register_failed",
      kind: payload.kind,
      updatedAt: Date.now(),
      message: err?.message,
    });
    /** Register is best-effort — never throw; 404 ok in mixed deploys. */
    if (__DEV__ && err?.response?.status !== 404) {
      const body = err?.response?.data;
      console.warn(
        "[pushTokens] register failed",
        err?.message,
        typeof body === "string" ? body : body?.msg ?? body?.error ?? ""
      );
    }
  }

  return payload;
}

export async function unregisterDevicePushToken(): Promise<void> {
  try {
    if (!(await getAccessToken())) return;
    const deviceId = await getDeviceId();
    await apiClient.delete(API_ROUTES.notifications.unregisterPushToken(deviceId), {
      // Sign-out is waiting on this: fail fast, and a 401 here must not count as session expiry.
      timeout: 5_000,
      _skipAuthSignOut: true,
    });
  } catch (err: any) {
    if (__DEV__ && err?.response?.status !== 404 && err?.response?.status !== 401) {
      console.warn("[pushTokens] unregister failed", err?.message);
    }
  }
}
