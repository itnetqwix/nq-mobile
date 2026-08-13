/**
 * Local notifications while the trainer is backgrounded with online grace active.
 * Server push is the backup when the app is force-killed.
 */

import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import {
  TRAINER_ONLINE_GRACE_MS,
  TRAINER_ONLINE_GRACE_WARNING_MS,
} from "./trainerOnlineGraceConstants";

const GRACE_WARNING_ID = "trainer-online-grace-warning";
const GRACE_EXPIRED_ID = "trainer-online-grace-expired";

export async function ensureTrainerAvailabilityNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("trainer_availability", {
    name: "Expert availability",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
  });
}

export async function scheduleTrainerOnlineGraceNotifications(): Promise<void> {
  await ensureTrainerAvailabilityNotificationChannel();
  await cancelTrainerOnlineGraceNotifications();

  const warningDelaySec = Math.max(
    1,
    Math.floor((TRAINER_ONLINE_GRACE_MS - TRAINER_ONLINE_GRACE_WARNING_MS) / 1000)
  );
  const expiredDelaySec = Math.max(1, Math.floor(TRAINER_ONLINE_GRACE_MS / 1000));

  await Notifications.scheduleNotificationAsync({
    identifier: GRACE_WARNING_ID,
    content: {
      title: "Still online?",
      body: "Reopen NetQwix within 5 minutes to stay available for instant lessons.",
      data: {
        kind: "trainer_online_grace_warning",
        category: "trainer_availability",
        audience: "trainer",
      },
      ...(Platform.OS === "android" ? { channelId: "trainer_availability" } : {}),
    },
    trigger: { seconds: warningDelaySec, type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL },
  });

  await Notifications.scheduleNotificationAsync({
    identifier: GRACE_EXPIRED_ID,
    content: {
      title: "You're now offline",
      body: "Turn Online back on to receive instant lesson requests.",
      data: {
        kind: "trainer_online_grace_expired",
        category: "trainer_availability",
        audience: "trainer",
      },
      ...(Platform.OS === "android" ? { channelId: "trainer_availability" } : {}),
    },
    trigger: { seconds: expiredDelaySec, type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL },
  });
}

export async function cancelTrainerOnlineGraceNotifications(): Promise<void> {
  await Promise.all([
    Notifications.cancelScheduledNotificationAsync(GRACE_WARNING_ID).catch(() => undefined),
    Notifications.cancelScheduledNotificationAsync(GRACE_EXPIRED_ID).catch(() => undefined),
  ]);
}
