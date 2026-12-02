import { navigateToBookTrainer, navigateToStoragePlan, navigationRef } from "../../navigation/navigationRef";
import type { ShellSurfaceRouteId } from "../../navigation/types";
import type { ChatTabOpenPayload } from "../../navigation/types";

export type NotificationRoute =
  | { kind: "meeting"; lessonId: string }
  | { kind: "feature"; featureId: string }
  | { kind: "shell"; surfaceId: ShellSurfaceRouteId; walletScreen?: "PointsActivity" }
  | { kind: "tab"; tab: "Chats" | "Schedule" | "Home" }
  | { kind: "chat"; open: ChatTabOpenPayload }
  | { kind: "trainer"; trainerId: string };

/**
 * Map push/inbox payload → navigation target. Shared by the notifications
 * screen and `PushNotificationBridge` so taps land in the same place.
 */
export function buildNotificationRoute(item: {
  title?: string;
  bookingInfo?: Record<string, unknown> | null;
  booking_info?: Record<string, unknown> | null;
  data?: Record<string, unknown>;
}): NotificationRoute | null {
  const data = item.data ?? {};
  const booking = (item.bookingInfo ?? item.booking_info ?? null) as Record<
    string,
    unknown
  > | null;
  const kind = String(data.kind ?? booking?.kind ?? "").toLowerCase();
  const category = String(data.category ?? booking?.category ?? "").toLowerCase();
  const title = String(item.title ?? "").toLowerCase();
  const lessonId = String(
    data.lessonId ??
      data.bookingId ??
      data.booking_id ??
      booking?.lessonId ??
      booking?.sessionId ??
      ""
  );

  if (kind === "points_earned" || kind === "points_expiring" || kind === "points_milestone") {
    return { kind: "shell", surfaceId: "wallet", walletScreen: "PointsActivity" };
  }

  if (
    kind === "trainer_payout_setup_reminder" ||
    kind === "wallet_payout_setup" ||
    kind === "coach_cancellation_fine" ||
    title.includes("settlement account") ||
    (title.includes("settlement") && title.includes("account"))
  ) {
    return { kind: "shell", surfaceId: "wallet" };
  }

  if ((kind === "abandoned_checkout" || kind === "waitlist_slot_open") && data.trainerId) {
    return { kind: "trainer", trainerId: String(data.trainerId) };
  }

  if (kind === "trainer_online_grace_expired" || kind === "trainer_online_grace_warning") {
    return { kind: "tab", tab: "Home" };
  }

  if (kind === "instant_lesson_request") {
    return { kind: "tab", tab: "Schedule" };
  }

  // Cancelled / expired / superseded — never open Meeting (stale join).
  if (
    kind === "instant_lesson_declined" ||
    kind === "instant_lesson_join_expired" ||
    kind === "instant_lesson_join_expired_trainer" ||
    kind === "instant_lesson_accept_expired" ||
    kind === "instant_lesson_accept_expired_trainer" ||
    kind === "instant_lesson_expire" ||
    kind === "instant_lesson_refund" ||
    kind === "scheduled_cancelled" ||
    kind === "scheduled_cancelled_trainer" ||
    kind === "scheduled_late_cancel_trainer" ||
    kind === "scheduled_late_cancel_trainee" ||
    kind === "scheduled_unconfirmed_expired" ||
    kind === "scheduled_unconfirmed_expired_trainer" ||
    kind === "scheduled_overlap_superseded" ||
    kind === "scheduled_overlap_superseded_trainer" ||
    kind.startsWith("reschedule")
  ) {
    return { kind: "feature", featureId: "upcoming-sessions" };
  }

  if (
    kind === "session_extension_request" ||
    kind === "meeting" ||
    kind === "instant_lesson_accept" ||
    kind === "instant_lesson_accepted" ||
    kind === "instant_lesson_join_reminder" ||
    (data.isInstant && data.outcome === "accepted")
  ) {
    if (lessonId) return { kind: "meeting", lessonId };
  }

  if (
    kind === "game_plan" ||
    category === "game_plan" ||
    kind === "gameplan" ||
    title.includes("game plan")
  ) {
    return { kind: "shell", surfaceId: "gamePlans" };
  }

  if (category === "friend_content" || kind === "session_content_grant") {
    return { kind: "feature", featureId: "friends" };
  }
  if (kind === "friend_clip_upload") {
    return { kind: "shell", surfaceId: "clips" };
  }

  const path = String(data.path ?? booking?.path ?? "").toLowerCase();
  if (
    kind === "session_recording_ready" ||
    path.includes("session-recordings") ||
    title.includes("recording ready")
  ) {
    return { kind: "shell", surfaceId: "sessionRecordings" };
  }

  if (kind === "chat_message" || kind === "chat") {
    const conversationId = String(data.conversationId ?? "");
    const partnerId = String(data.senderId ?? data.receiverId ?? "");
    if (conversationId && partnerId) {
      return {
        kind: "chat",
        open: {
          conversationId,
          partner: {
            _id: partnerId,
            fullname: String(data.senderName ?? data.partnerName ?? "Chat"),
            profile_picture: data.profilePicture as string | undefined,
          },
        },
      };
    }
    return { kind: "tab", tab: "Chats" };
  }

  if (
    title.includes("book") ||
    title.includes("session") ||
    title.includes("confirm") ||
    title.includes("reminder") ||
    title.includes("minute") ||
    title.includes("ended") ||
    title.includes("cancel") ||
    lessonId
  ) {
    return { kind: "feature", featureId: "upcoming-sessions" };
  }
  if (title.includes("friend")) {
    return { kind: "feature", featureId: "friends" };
  }
  if (title.includes("clip") || title.includes("video")) {
    return { kind: "shell", surfaceId: "clips" };
  }
  if (title.includes("plan")) {
    return { kind: "shell", surfaceId: "gamePlans" };
  }
  if (title.includes("payment") || title.includes("transaction")) {
    return { kind: "shell", surfaceId: "transactions" };
  }
  if (title.includes("message") || title.includes("chat")) {
    return { kind: "tab", tab: "Chats" };
  }
  return null;
}

export function navigateNotificationRoute(route: NotificationRoute): boolean {
  if (!navigationRef.isReady()) return false;
  try {
    switch (route.kind) {
      case "meeting":
        navigationRef.navigate("Meeting", { lessonId: route.lessonId });
        return true;
      case "feature":
        (navigationRef as any).navigate("Main", {
          screen: "Tabs",
          params: {
            screen: "Home",
            params: {
              screen: "DashboardFeature",
              params: { featureId: route.featureId },
            },
          },
        });
        return true;
      case "shell":
        (navigationRef as any).navigate("Main", {
          screen: "Tabs",
          params: {
            screen: "Home",
            params: {
              screen: "ShellSurface",
              params: { surfaceId: route.surfaceId, walletScreen: route.walletScreen },
            },
          },
        });
        return true;
      case "tab":
        (navigationRef as any).navigate("Main", {
          screen: "Tabs",
          params: { screen: route.tab },
        });
        return true;
      case "chat":
        (navigationRef as any).navigate("Main", {
          screen: "Tabs",
          params: {
            screen: "Chats",
            params: { open: route.open },
          },
        });
        return true;
      case "trainer":
        return navigateToBookTrainer(route.trainerId);
      default:
        return false;
    }
  } catch {
    return false;
  }
}

/** Push tap handler — uses `data` + title from the notification payload. */
export function routePushNotificationTap(
  title: string,
  data: Record<string, unknown>
): boolean {
  const kind = String(data.kind ?? "").toLowerCase();
  const lessonId = String(
    data.lessonId ?? data.bookingId ?? data.booking_id ?? ""
  );

  if (kind === "instant_lesson_request") {
    return navigateNotificationRoute({ kind: "tab", tab: "Schedule" });
  }

  // Plan reminders (ending / renews / payment failed / ended / autopay failed) → the plan screen.
  if (kind.startsWith("storage_")) {
    return navigateToStoragePlan();
  }

  if (kind === "session_recording_ready") {
    return navigateNotificationRoute({
      kind: "shell",
      surfaceId: "sessionRecordings",
    });
  }

  if (
    kind === "instant_lesson_declined" ||
    kind === "instant_lesson_join_expired" ||
    kind === "instant_lesson_join_expired_trainer" ||
    kind === "instant_lesson_accept_expired" ||
    kind === "instant_lesson_accept_expired_trainer" ||
    kind === "instant_lesson_expire" ||
    kind === "instant_lesson_refund" ||
    kind === "scheduled_cancelled" ||
    kind === "scheduled_cancelled_trainer" ||
    kind === "scheduled_late_cancel_trainer" ||
    kind === "scheduled_late_cancel_trainee" ||
    kind === "scheduled_unconfirmed_expired" ||
    kind === "scheduled_unconfirmed_expired_trainer" ||
    kind === "scheduled_overlap_superseded" ||
    kind === "scheduled_overlap_superseded_trainer"
  ) {
    return navigateNotificationRoute({
      kind: "feature",
      featureId: "upcoming-sessions",
    });
  }

  if (
    kind === "meeting" ||
    kind === "instant_lesson_accept" ||
    kind === "instant_lesson_accepted" ||
    kind === "instant_lesson_join_reminder" ||
    (data.isInstant && data.outcome === "accepted")
  ) {
    if (lessonId) {
      return navigateNotificationRoute({ kind: "meeting", lessonId });
    }
  }

  const route = buildNotificationRoute({ title, data, bookingInfo: data });
  if (route) return navigateNotificationRoute(route);

  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: { surfaceId: "notifications" as ShellSurfaceRouteId },
      },
    },
  });
  return true;
}
