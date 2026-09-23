/**
 * Present a system notification when the app receives an inbox event while
 * backgrounded. Foreground toasts are handled by NotificationToast.
 */
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import * as Device from "expo-device";

import { configureAndroidChannels } from "./pushTokens";
import { shouldDeliverOnThisDevice } from "../../lib/notifications/notificationDeliveryGate";

let channelsReady = false;

/** Suppress duplicate local banners for the same inbox/push event. */
const RECENT_PRESENT_MS = 90_000;
const recentPresented = new Map<string, number>();

function presentDedupeKey(data?: Record<string, unknown>): string | null {
  if (!data) return null;
  const id = data.notificationId ?? data._id;
  if (id != null && String(id)) return `id:${String(id)}`;
  const kind = String(data.kind ?? "").toLowerCase();
  const booking = String(
    data.bookingId ?? data.lessonId ?? data.booking_id ?? ""
  );
  if (kind && booking) return `${kind}:${booking}`;
  return null;
}

function wasRecentlyPresented(data?: Record<string, unknown>): boolean {
  const key = presentDedupeKey(data);
  if (!key) return false;
  const last = recentPresented.get(key);
  return !!(last && Date.now() - last < RECENT_PRESENT_MS);
}

function markPresented(data?: Record<string, unknown>): void {
  const key = presentDedupeKey(data);
  if (!key) return;
  recentPresented.set(key, Date.now());
  if (recentPresented.size > 200) {
    const cutoff = Date.now() - RECENT_PRESENT_MS;
    for (const [k, ts] of recentPresented) {
      if (ts < cutoff) recentPresented.delete(k);
    }
  }
}

async function ensureChannels() {
  if (channelsReady) return;
  await configureAndroidChannels();
  channelsReady = true;
}

export async function presentInboxNotification(
  title: string,
  body?: string,
  data?: Record<string, unknown>
): Promise<void> {
  if (!Device.isDevice) return;
  if (AppState.currentState === "active") return;
  if (!shouldDeliverOnThisDevice(data)) return;
  if (wasRecentlyPresented(data)) return;

  const perm = (await Notifications.getPermissionsAsync()) as {
    granted?: boolean;
  };
  if (!perm.granted) return;

  await ensureChannels();

  try {
    markPresented(data);
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: body?.trim() || "Open NetQwix to view.",
        data: data ?? {},
        sound: true,
        ...(Platform.OS === "android" ? { channelId: "default" } : {}),
      },
      trigger: null,
    });
  } catch {
    /* best effort — push from server may still arrive */
  }
}

/** Call when a remote push arrives so socket-side local presents are skipped. */
export function markRemoteNotificationPresented(
  data?: Record<string, unknown>
): void {
  markPresented(data);
}
