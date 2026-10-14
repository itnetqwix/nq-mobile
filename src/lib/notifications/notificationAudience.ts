/**
 * Client mirror of backend `notificationAudience.ts`.
 * Filters push + socket inbox events so trainer-only alerts never show on trainee builds.
 */

export type NotificationAudience = "trainer" | "trainee" | "any";

export const NOTIFICATION_KIND_AUDIENCE: Record<string, NotificationAudience> = {
  trainer_online_grace_warning: "trainer",
  trainer_online_grace_expired: "trainer",
  trainer_payout_setup_reminder: "trainer",
  instant_lesson_request: "trainer",
  instant_lesson_accept_expired_trainer: "trainer",
  instant_lesson_join_expired_trainer: "trainer",
  scheduled_cancelled_trainer: "trainer",
  scheduled_late_cancel_trainer: "trainer",
  coach_cancellation_fine: "trainer",
  scheduled_unconfirmed_expired_trainer: "trainer",
  scheduled_overlap_superseded_trainer: "trainer",
  verification_approved: "trainer",
  verification_rejected: "trainer",
  session_extension_request: "trainer",
  booking_created: "trainer",
  booking_created_instant: "trainer",
  booking_created_scheduled: "trainer",
  reschedule_requested_trainer: "trainer",
  rescheduled_pending_trainer: "trainer",
  reschedule_withdrawn_trainer: "trainer",
  reschedule_accepted_trainee: "trainee",
  reschedule_declined_trainee: "trainee",
  reschedule_expired_trainee: "trainee",

  trainer_nudge: "trainee",
  instant_lesson_accepted: "trainee",
  instant_lesson_declined: "trainee",
  instant_lesson_accept_expired: "trainee",
  instant_lesson_expire: "trainee",
  instant_lesson_refund: "trainee",
  instant_lesson_join_expired: "trainee",
  scheduled_cancelled: "trainee",
  scheduled_late_cancel_trainee: "trainee",
  scheduled_trainer_no_show: "trainee",
  scheduled_unconfirmed_expired: "trainee",
  scheduled_overlap_superseded: "trainee",
  account_approved: "trainee",
  account_rejected: "trainee",
  re_engagement: "trainee",
  abandoned_checkout: "trainee",
  waitlist_slot_open: "trainee",
  // Coach gets a "game plan sent" push too; recipient is always the right role.
  game_plan: "any",

  instant_lesson_join_reminder: "any",
  scheduled_confirmed: "any",
  session_reminder: "any",
  booking_reminder: "any",
  session_starting: "any",
  chat_message: "any",
  friend_clip_upload: "any",
  session_content_grant: "trainer",
  broadcast: "any",
  notification: "any",
  meeting: "any",
  instant_lesson_accept: "any",
};

const CATEGORY_AUDIENCE: Record<string, NotificationAudience> = {
  trainer_availability: "trainer",
  game_plan: "any",
};

/** Legacy client/socket rows often omit `kind` — infer from title/body copy. */
export function audienceFromNotificationCopy(
  title?: string | null,
  description?: string | null
): NotificationAudience | null {
  const t = String(title ?? "").trim().toLowerCase();
  const d = String(description ?? "").trim().toLowerCase();
  if (!t) return null;

  if (
    t.includes("new booking request") ||
    t.includes("instant lesson request") ||
    t === "unconfirmed session expired" ||
    t === "pending session superseded"
  ) {
    return "trainer";
  }

  if (
    t.includes("expert content unlocked") ||
    t.includes("trainer content unlocked") ||
    t === "enthusiast content unlocked"
  ) {
    // Legacy unlock rows were mis-sent to enthusiasts; treat as trainer-only.
    return "trainer";
  }

  if (t === "session confirmation" || t.includes("session confirmed")) {
    return "trainee";
  }

  if (t === "session cancelled" || t === "session cancellation") {
    if (d.includes("no payout") || d.includes("enthusiast cancelled")) {
      return "trainer";
    }
    if (
      d.includes("declined by the coach") ||
      d.includes("refund") ||
      d.includes("your scheduled session") ||
      d.includes("your session request")
    ) {
      return "trainee";
    }
  }

  return null;
}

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
  data?: Record<string, unknown> | null,
  title?: string | null,
  description?: string | null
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

  const fromCopy = audienceFromNotificationCopy(
    title ?? (typeof data?.title === "string" ? data.title : null),
    description ??
      (typeof data?.description === "string" ? data.description : null)
  );
  if (fromCopy) return fromCopy;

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
  data?: Record<string, unknown> | null,
  title?: string | null,
  description?: string | null
): boolean {
  const audience = resolveNotificationAudience(data, title, description);
  return audienceMatchesAccountType(audience, accountType);
}
