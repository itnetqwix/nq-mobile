/**
 * Client mirror of backend `notificationAudience.ts`.
 * Filters push + socket inbox events so trainer-only alerts never show on trainee builds.
 */

export type NotificationAudience = "trainer" | "trainee" | "any";

export const NOTIFICATION_KIND_AUDIENCE: Record<string, NotificationAudience> = {
  trainer_online_grace_warning: "trainer",
  trainer_online_grace_expired: "trainer",
  instant_lesson_request: "trainer",
  instant_lesson_accept_expired_trainer: "trainer",
  instant_lesson_join_expired_trainer: "trainer",
  scheduled_cancelled_trainer: "trainer",
  scheduled_unconfirmed_expired_trainer: "trainer",
  scheduled_overlap_superseded_trainer: "trainer",
  verification_approved: "trainer",
  verification_rejected: "trainer",
  booking_created: "trainer",

  trainer_nudge: "trainee",
  instant_lesson_accepted: "trainee",
  instant_lesson_declined: "trainee",
  instant_lesson_accept_expired: "trainee",
  instant_lesson_expire: "trainee",
  instant_lesson_refund: "trainee",
  instant_lesson_join_expired: "trainee",
  scheduled_cancelled: "trainee",
  scheduled_unconfirmed_expired: "trainee",
  scheduled_overlap_superseded: "trainee",
  account_approved: "trainee",
  account_rejected: "trainee",
  re_engagement: "trainee",
  game_plan: "trainee",

  instant_lesson_join_reminder: "any",
  scheduled_confirmed: "any",
  session_reminder: "any",
  booking_reminder: "any",
  session_starting: "any",
  chat_message: "any",
  friend_clip_upload: "any",
  session_content_grant: "any",
  broadcast: "any",
  notification: "any",
  meeting: "any",
  instant_lesson_accept: "any",
};

const CATEGORY_AUDIENCE: Record<string, NotificationAudience> = {
  trainer_availability: "trainer",
  game_plan: "trainee",
};

export function normalizeAccountRole(
  accountType: string | null | undefined
): "trainer" | "trainee" | "admin" | "unknown" {
  const role = String(accountType ?? "").trim().toLowerCase();
  if (role === "trainer") return "trainer";
  if (role === "trainee") return "trainee";
  if (role === "admin") return "admin";
  return "unknown";
}

export function resolveNotificationAudience(
  data?: Record<string, unknown> | null
): NotificationAudience {
  const explicit = String(data?.audience ?? "").toLowerCase();
  if (explicit === "trainer" || explicit === "trainee" || explicit === "any") {
    return explicit;
  }

  const kind = String(data?.kind ?? "").toLowerCase();
  if (kind && NOTIFICATION_KIND_AUDIENCE[kind]) {
    return NOTIFICATION_KIND_AUDIENCE[kind];
  }

  const category = String(data?.category ?? "").toLowerCase();
  if (category && CATEGORY_AUDIENCE[category]) {
    return CATEGORY_AUDIENCE[category];
  }

  return "any";
}

export function audienceMatchesAccountType(
  audience: NotificationAudience,
  accountType: string | null | undefined
): boolean {
  if (audience === "any") return true;
  const role = normalizeAccountRole(accountType);
  if (audience === "trainer") return role === "trainer";
  if (audience === "trainee") return role === "trainee";
  return true;
}

/** True when this device user should see the notification. */
export function shouldDeliverNotification(
  accountType: string | null | undefined,
  data?: Record<string, unknown> | null
): boolean {
  const audience = resolveNotificationAudience(data);
  return audienceMatchesAccountType(audience, accountType);
}
