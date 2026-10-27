/**
 * PushNotificationBridge
 * ─────────────────────────────────────────────────────────────────────────────
 * Single mount point for everything `expo-notifications` related:
 *
 *   1. Sets the global handler (alert/badge/sound + suppress in meeting).
 *   2. On sign-in, registers the device push token with the backend.
 *   3. On sign-out, unregisters it.
 *   4. Routes notification taps to the correct deep link (meeting / inbox /
 *      booking) via the shared `navigationRef`.
 *   5. Handles instant-lesson Accept / Decline notification actions.
 */

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../lib/queryKeys";
import * as Notifications from "expo-notifications";
import { Alert, AppState, Linking } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useAuth } from "../auth/context/AuthContext";
import { routePushNotificationTap } from "../../lib/notifications/notificationRouting";
import { revokeSessionRecordingPublicLink } from "../calling/sessionRecordingApi";
import { presentNativeInstantLessonIncoming } from "../instant-lesson/InstantLessonCallKeepBridge";
import {
  configureInstantLessonNotificationCategories,
  dismissInstantLessonIncomingCall,
  parseInstantLessonNotificationData,
  INSTANT_LESSON_NOTIFICATION_ACTIONS,
  presentInstantLessonIncomingCall,
} from "../instant-lesson/instantLessonIncomingNotifications";
import {
  emitInstantLessonIncomingRequest,
  getInstantLessonActionHandlers,
} from "../instant-lesson/instantLessonBridge";
import { stashInstantLessonNotificationAction } from "../instant-lesson/instantLessonPendingAction";
import {
  configureAndroidChannels,
  registerDevicePushToken,
  requestPushPermissionForReason,
  unregisterDevicePushToken,
} from "./pushTokens";
import {
  setActiveNotificationAccountType,
  shouldDeliverOnThisDevice,
} from "../../lib/notifications/notificationDeliveryGate";
import { markRemoteNotificationPresented } from "./inboxLocalNotification";

function notificationPresentationFlags(data: Record<string, unknown> | undefined) {
  if (!shouldDeliverOnThisDevice(data)) {
    return {
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    };
  }
  // Foreground only: the received listener opens the accept modal instead of a banner.
  const isInstantCall = String(data?.kind ?? "") === "instant_lesson_request";
  return {
    shouldPlaySound: !isInstantCall,
    shouldSetBadge: true,
    shouldShowBanner: !isInstantCall,
    shouldShowList: true,
  };
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as Record<string, unknown> | undefined;
    markRemoteNotificationPresented(data);
    return notificationPresentationFlags(data);
  },
});

async function handleInstantLessonNotificationAction(
  actionId: string,
  data: Record<string, unknown>
): Promise<void> {
  const payload = parseInstantLessonNotificationData(data);
  if (!payload) return;

  const handlers = getInstantLessonActionHandlers();

  if (actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.ACCEPT) {
    if (handlers.acceptIncoming) {
      await handlers.acceptIncoming(payload);
    } else {
      await stashInstantLessonNotificationAction(
        INSTANT_LESSON_NOTIFICATION_ACTIONS.ACCEPT,
        payload
      );
    }
    await dismissInstantLessonIncomingCall(payload.lessonId);
    return;
  }

  if (actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.DECLINE) {
    if (handlers.declineIncoming) {
      await handlers.declineIncoming(payload.lessonId);
    } else {
      await stashInstantLessonNotificationAction(
        INSTANT_LESSON_NOTIFICATION_ACTIONS.DECLINE,
        payload
      );
    }
    await dismissInstantLessonIncomingCall(payload.lessonId);
  }
}

export function PushNotificationBridge() {
  const { status, accountType } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    setActiveNotificationAccountType(status === "signedIn" ? accountType : null);
  }, [status, accountType]);

  useEffect(() => {
    void configureAndroidChannels();
    void configureInstantLessonNotificationCategories();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (status === "signedIn") {
      /**
       * Just-in-time policy: we never *ask* for the OS prompt on app
       * launch. We only re-register the token when permission was
       * already granted from a previous opt-in (e.g. user toggled
       * booking reminders last session). The OS prompt itself is
       * triggered via `requestPushPermissionForReason` at the moment
       * the user opts into a notify-able feature.
       */
      void (async () => {
        try {
          const result = await registerDevicePushToken();
          if (cancelled || !result) {
            const prompted = await AsyncStorage.getItem("nq.push.prompted.v1");
            if (!prompted && !cancelled) {
              const ok = await requestPushPermissionForReason("booking_reminder");
              if (ok) {
                await AsyncStorage.setItem("nq.push.prompted.v1", "1");
              }
            }
          }
        } catch (err) {
          if (__DEV__) {
            console.warn("[pushTokens] launch register/prompt failed", err);
          }
        }
      })();
    } else if (status === "signedOut") {
      void unregisterDevicePushToken();
    }
    return () => {
      cancelled = true;
    };
  }, [status]);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      if (String(data?.kind ?? "").startsWith("points_")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.points.balance });
        void queryClient.invalidateQueries({ queryKey: queryKeys.points.ledger });
      }
      markRemoteNotificationPresented(data);
      if (!shouldDeliverOnThisDevice(data)) return;
      const payload = parseInstantLessonNotificationData(data);
      if (!payload) return;
      emitInstantLessonIncomingRequest(payload);
      void (async () => {
        if (AppState.currentState === "active") return;
        const nativeShown = await presentNativeInstantLessonIncoming(payload);
        if (!nativeShown) {
          void presentInstantLessonIncomingCall(payload);
        }
      })();
    });

    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      const content = event.notification.request.content;
      const data = (content.data ?? {}) as Record<string, unknown>;
      if (!shouldDeliverOnThisDevice(data)) return;
      const actionId = event.actionIdentifier;

      if (
        actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.ACCEPT ||
        actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.DECLINE
      ) {
        void handleInstantLessonNotificationAction(actionId, data);
        return;
      }

      if (Notifications.DEFAULT_ACTION_IDENTIFIER === actionId) {
        const payload = parseInstantLessonNotificationData(data);
        if (payload) {
          emitInstantLessonIncomingRequest(payload);
        }
      }

      const title = String(content.title ?? "");
      handlePushTap(title, data);
    });

    return () => {
      received.remove();
      response.remove();
    };
  }, []);

  /** Recover a tap that launched the app from a killed state. */
  useEffect(() => {
    if (status !== "signedIn") return;
    let cancelled = false;

    void (async () => {
      const last = await Notifications.getLastNotificationResponseAsync();
      if (!last || cancelled) return;

      const content = last.notification.request.content;
      const data = (content.data ?? {}) as Record<string, unknown>;
      if (!shouldDeliverOnThisDevice(data)) return;

      const actionId = last.actionIdentifier;
      if (
        actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.ACCEPT ||
        actionId === INSTANT_LESSON_NOTIFICATION_ACTIONS.DECLINE
      ) {
        void handleInstantLessonNotificationAction(actionId, data);
        return;
      }

      if (Notifications.DEFAULT_ACTION_IDENTIFIER === actionId) {
        const payload = parseInstantLessonNotificationData(data);
        if (payload) {
          emitInstantLessonIncomingRequest(payload);
        }
      }

      handlePushTap(String(content.title ?? ""), data);
    })();

    return () => {
      cancelled = true;
    };
  }, [status]);

  return null;
}

function handlePushTap(title: string, data: Record<string, unknown>) {
  if (!shouldDeliverOnThisDevice(data)) return;
  const kind = String(data.kind ?? "").toLowerCase();
  if (kind === "instant_lesson_request") {
    const payload = parseInstantLessonNotificationData(data);
    if (payload) {
      emitInstantLessonIncomingRequest(payload);
    }
  }
  if (kind === "session_recording_public_link" && typeof data.url === "string") {
    promptPartnerPublicRecordingLink(title, data.url);
    return;
  }
  routePushNotificationTap(title, data);
}

/** Lesson partner: watch the public link or turn it off (revoke by token). */
function promptPartnerPublicRecordingLink(title: string, url: string) {
  const token = url.split("/r/")[1]?.split(/[?#]/)[0] ?? "";
  Alert.alert(
    title || "Lesson recording shared publicly",
    "Anyone with this link can watch your lesson. You can turn it off.",
    [
      { text: "Close", style: "cancel" },
      {
        text: "Turn off link",
        style: "destructive",
        onPress: () => {
          void revokeSessionRecordingPublicLink({ token })
            .then(() => Alert.alert("Public link turned off."))
            .catch((e: unknown) =>
              Alert.alert("", e instanceof Error ? e.message : "Could not turn off link.")
            );
        },
      },
      { text: "Watch", onPress: () => void Linking.openURL(url) },
    ]
  );
}
