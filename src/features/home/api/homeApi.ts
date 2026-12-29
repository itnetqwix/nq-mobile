import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { dedupeRowsById, dedupeTrainersById } from "../../../lib/lists/trainerListUtils";
import { idempotencyHeaders, newIdempotencyKey, stableIdempotencyKey } from "../../../lib/idempotency";

export { dedupeRowsById } from "../../../lib/lists/trainerListUtils";

/**
 * `/user/all-online-user` returns `ResponseBuilder` JSON; `data` may be an aggregate row
 * `{ trainer_info: { _id, fullName, … } }` per `userService.getAllLatestOnlineUser`.
 * Normalize to flat trainer objects for UI (matches web `onlineUsers` usage).
 */
function normalizeOnlineTrainerRows(raw: unknown): any[] {
  const rows = Array.isArray(raw) ? raw : [];
  const out: any[] = [];
  for (const row of rows) {
    const t = (row as any)?.trainer_info ?? row;
    const id = t?._id ?? (row as any)?.trainer_id;
    if (!id) continue;
    const listedOnline = (row as any)?.is_online ?? true;
    out.push({
      _id: String(id),
      id: String(id),
      fullname: t.fullname ?? t.fullName,
      fullName: t.fullName ?? t.fullname,
      profile_picture: t.profile_picture,
      category: t.category,
      account_type: t.account_type ?? "Trainer",
      status: t.status,
      trainer_verification: t.trainer_verification,
      extraInfo: t.extraInfo,
      is_online: listedOnline,
    });
  }
  return dedupeTrainersById(out);
}

export type InstantEligibilityResult = {
  eligible: boolean;
  reasons: string[];
  durationMinutes: number;
  totalWindowMinutes: number;
  acceptDeadlinePreview?: string;
  trainerTimezone?: string;
  recording_plan_enabled?: boolean;
};

export async function fetchInstantLessonEligibility(
  trainerId: string,
  durationMinutes: number
): Promise<InstantEligibilityResult> {
  const res = await apiClient.get(API_ROUTES.trainee.instantLessonEligibility, {
    params: { trainerId, durationMinutes },
  });
  return res.data?.data ?? res.data;
}

export async function fetchOnlineUsers(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.allOnlineUser);
  const body = res.data as Record<string, unknown>;
  const raw =
    body?.result ??
    body?.data ??
    (Array.isArray(body) ? body : null);
  if (Array.isArray(raw)) return normalizeOnlineTrainerRows(raw);
  if (raw && typeof raw === "object" && Array.isArray((raw as any).data)) {
    return normalizeOnlineTrainerRows((raw as any).data);
  }
  return [];
}

/** Backend returns `{ data: Session[], page, limit, hasMore, ... }` for scheduled-meetings. */
export async function fetchScheduledMeetings(
  status = "upcoming",
  options?: { limit?: number; id?: string }
): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.scheduledMeetings, {
    params: {
      status,
      limit: options?.limit ?? 100,
      ...(options?.id ? { id: options.id } : {}),
    },
  });
  const body = res.data?.result ?? res.data;
  const rows = Array.isArray(body) ? body : body && Array.isArray(body.data) ? body.data : [];
  return dedupeRowsById(rows);
}

/**
 * Load a single booking row for the meeting screen (ICE servers, clips, participants).
 * Mirrors web `MeetingPage` which reads `iceServers` from scheduled meeting details.
 */
export async function fetchMeetingSession(lessonId: string): Promise<any | null> {
  if (!lessonId) return null;
  try {
    // No `status`: asked for "upcoming", the API ignores `id` and answers with the next lesson.
    const res = await apiClient.get(API_ROUTES.user.scheduledMeetings, {
      params: { id: lessonId },
    });
    const body = res.data?.result ?? res.data;
    const rows = Array.isArray(body) ? body : body?.data;
    if (!Array.isArray(rows)) return null;
    return rows.find((row) => String(row?._id) === String(lessonId)) ?? null;
  } catch {
    return null;
  }
}

export type BookedSessionStatus = "booked" | "confirmed" | "canceled" | "completed" | "upcoming";

/** PUT /user/update-booked-session/:id — trainer confirm / cancel (web parity). */
export async function updateBookedSessionStatus(
  sessionId: string,
  booked_status: BookedSessionStatus,
  extra?: { expected_refund_percent?: number }
): Promise<{ result?: any; refund?: { refunded: boolean; error?: string; percent?: number } }> {
  const { data } = await apiClient.put(API_ROUTES.user.updateBookedSession(sessionId), {
    booked_status,
    ...extra,
  });
  return data ?? {};
}

export type CancelQuote = {
  allowed: boolean;
  blocked_reason: string | null;
  basis: "pending" | "trainer_cancel" | "policy_tier";
  refund_percent: number;
  paid_amount: number;
  refund_amount: number;
  hours_before_start: number | null;
  tiers: { minHoursBefore: number; refundPercent: number }[];
  policy_version: number | null;
  /** When the refund next drops (trainee, confirmed sessions only). */
  next_change_at?: string | null;
  next_refund_percent?: number | null;
  /** End of the post-booking free-cancel window, when it applies. */
  grace_ends_at?: string | null;
  refund_destination?: "wallet" | "card" | "mixed" | null;
  /** Coach caller only: monthly cancel-after-accept count and the fine this cancel would add. */
  coach_penalty?: import("../../../lib/sessions/cancellationPolicy").CoachPenaltyPreview | null;
};

/** GET /user/booked-session/:id/cancel-quote — refund the caller gets if they cancel now. */
export async function fetchCancelQuote(sessionId: string): Promise<CancelQuote> {
  const { data } = await apiClient.get(API_ROUTES.user.cancelQuote(sessionId));
  return data?.quote;
}

export type EndSessionEarlyResponse = {
  session?: {
    status?: string;
    actual_end_at?: string;
    end_time?: string;
    early_end_trainer_ack_at?: string | null;
    early_end_trainee_ack_at?: string | null;
  };
};

/** POST /user/session-end-early/:sessionId — mark live session ended before booked window ends. */
export async function endSessionEarly(
  sessionId: string,
  reason?: { reasonCode?: string; reasonText?: string } | null
): Promise<EndSessionEarlyResponse> {
  const { data } = await apiClient.post(API_ROUTES.user.sessionEndEarly(sessionId), reason ?? {});
  return (data?.data ?? data?.result ?? data) as EndSessionEarlyResponse;
}

export type SessionDepartureStatus = {
  sessionId: string;
  active: boolean;
  initiatedByRole: "trainer" | "trainee" | null;
  initiatedByUserId: string | null;
  initiatedAt: string | null;
  pendingForUserId: string | null;
  stayedActiveAt: string | null;
  rejoinDeadlineAt: string | null;
  concernRaisedAt: string | null;
  canRaiseConcern: boolean;
  bookedEndAt: string | null;
  /** Present when the booking row has actual_end_at set. */
  actualEndAt?: string | null;
  departedDisplayName?: string | null;
  leaveReasonCode?: string | null;
  leaveReasonText?: string | null;
};

export type SessionDepartureResponse = {
  departure?: SessionDepartureStatus;
  ended?: boolean;
  submitted?: boolean;
};

/** True when the session booking has ended (from GET or POST departure APIs). */
export function isSessionEndedFromDeparture(
  res: SessionDepartureResponse | null | undefined
): boolean {
  if (!res) return false;
  if (res.ended === true) return true;
  if (res.departure?.actualEndAt) return true;
  return false;
}

/** POST /user/session-departure/:sessionId — initiate asymmetric end-call departure. */
export async function initiateSessionDeparture(
  sessionId: string,
  reason?: { reasonCode?: string; reasonText?: string } | null
): Promise<SessionDepartureResponse> {
  const { data } = await apiClient.post(
    API_ROUTES.user.sessionDeparture(sessionId),
    reason ?? {}
  );
  return (data?.data ?? data?.result ?? data) as SessionDepartureResponse;
}

/** POST /user/session-departure-response/:sessionId */
export async function respondSessionDeparture(
  sessionId: string,
  acceptEnd: boolean,
  reason?: { reasonCode?: string; reasonText?: string } | null
): Promise<SessionDepartureResponse> {
  const { data } = await apiClient.post(API_ROUTES.user.sessionDepartureResponse(sessionId), {
    acceptEnd,
    ...(reason ?? {}),
  });
  return (data?.data ?? data?.result ?? data) as SessionDepartureResponse;
}

/** POST /user/session-departure-concern/:sessionId */
export async function raiseSessionDepartureConcern(
  sessionId: string,
  description?: string
): Promise<SessionDepartureResponse> {
  const { data } = await apiClient.post(API_ROUTES.user.sessionDepartureConcern(sessionId), {
    description,
  });
  return (data?.data ?? data?.result ?? data) as SessionDepartureResponse;
}

/** GET /user/session-departure-status/:sessionId */
export async function fetchSessionDepartureStatus(
  sessionId: string
): Promise<SessionDepartureResponse> {
  const { data } = await apiClient.get(API_ROUTES.user.sessionDepartureStatus(sessionId));
  return (data?.data ?? data?.result ?? data) as SessionDepartureResponse;
}

export type SessionCancellation = {
  cancelled_by: "trainee" | "trainer" | "admin" | "system";
  cancelled_at: string | null;
  refund_percent: number | null;
  late_cancel: boolean;
  refunded_amount: number | null;
  coach_payout_amount: number | null;
};

export type SessionDetailResponse = {
  session: Record<string, unknown>;
  trainer: Record<string, unknown> | null;
  trainee: Record<string, unknown> | null;
  escrow: Record<string, unknown> | null;
  payment?: Record<string, unknown>;
  refund?: {
    status?: string | null;
    reason?: string | null;
    reason_label?: string | null;
    transfer?: Record<string, unknown> | null;
  };
  /** Null unless the booking is cancelled. Amounts in dollars. */
  cancellation?: SessionCancellation | null;
  cancellation_policy?: {
    tiers: { minHoursBefore: number; refundPercent: number }[];
    grace?: { minutes: number; minHoursBeforeStart: number };
  } | null;
  ops_events?: Array<Record<string, unknown>>;
  extension_breakdown?: Array<Record<string, unknown>>;
  payment_summary?: Record<string, unknown> | null;
  reschedule?: RescheduleInfo | null;
  reschedule_history?: Array<{
    from_start_time: string | null;
    to_start_time: string | null;
    changed_by_role: "trainee" | "trainer" | null;
    mode: "pending_edit" | "accepted_request" | null;
    at: string | null;
  }>;
};

/** `reschedule` block on session rows + detail; the server decides eligibility. */
export type RescheduleInfo = {
  allowed: boolean;
  mode: "pending_edit" | "request" | null;
  blocked_reason: string | null;
  count: number;
  max: number;
  request: {
    status: "pending" | "accepted" | "declined" | "withdrawn" | "expired";
    start_time: string | null;
    end_time: string | null;
    decline_reason: string | null;
  } | null;
};

/** POST /user/booked-session/:id/reschedule — trainee moves a pending booking or asks to move a confirmed one. */
export async function requestReschedule(
  sessionId: string,
  slot: { booked_date: string; session_start_time: string; session_end_time: string; time_zone: string }
): Promise<{ mode?: "pending_edit" | "request" }> {
  const { data } = await apiClient.post(API_ROUTES.user.reschedule(sessionId), slot);
  return data?.data ?? data?.result ?? data ?? {};
}

/** POST /user/booked-session/:id/reschedule/respond — coach accept/decline, trainee withdraw. */
export async function respondReschedule(
  sessionId: string,
  action: "accept" | "decline" | "withdraw"
): Promise<unknown> {
  const { data } = await apiClient.post(API_ROUTES.user.rescheduleRespond(sessionId), { action });
  return data?.data ?? data?.result ?? data;
}

/** Full session payload for booking detail modals (trainer + trainee). */
export async function fetchSessionDetail(bookingId: string): Promise<SessionDetailResponse> {
  const res = await apiClient.get(API_ROUTES.user.sessionDetail(bookingId));
  return res.data?.data ?? res.data;
}

export async function fetchFriendRequests(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.friendRequests);
  return res.data?.friendRequests ?? res.data ?? [];
}

export async function fetchSentFriendRequests(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.sentFriendRequests);
  return res.data?.sentRequests ?? res.data ?? [];
}

export async function fetchRecentTrainees(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.trainer.getRecentTrainees);
  return extractApiArray(res.data).filter(
    (row) =>
      row &&
      typeof row === "object" &&
      ("_id" in row || "fullname" in row || "fullName" in row)
  );
}

export type ReviewReplyMessage = {
  _id: string;
  authorRole: "trainer" | "trainee";
  text: string;
  createdAt?: string;
};

export type MyTrainerStats = {
  avgRating: number | null;
  reviewCount: number;
  reviews: Array<{
    _id?: string;
    updatedAt?: string;
    status?: string;
    trainee_fullname?: string;
    trainee_picture?: string;
    ratings?: {
      trainee?: {
        sessionRating?: number;
        audioVideoRating?: number;
        recommendRating?: number;
        title?: string;
        remarksInfo?: string;
        comment?: string;
        replies?: ReviewReplyMessage[];
      };
    };
  }>;
};

/** Appends a message to the review thread; server enforces participant-only, 500 chars. */
export async function postReviewReply(sessionId: string, text: string): Promise<ReviewReplyMessage[]> {
  const res = await apiClient.post(API_ROUTES.trainer.reviewReplies(sessionId), { text });
  return (res.data?.data?.replies ?? []) as ReviewReplyMessage[];
}

export async function fetchMyTrainerStats(): Promise<MyTrainerStats> {
  const res = await apiClient.get(API_ROUTES.trainer.myStats, {
    _skipAuthSignOut: true,
  });
  const raw = (res.data?.data ?? res.data?.result ?? res.data ?? {}) as Partial<MyTrainerStats>;
  return {
    avgRating: typeof raw.avgRating === "number" ? raw.avgRating : null,
    reviewCount:
      typeof raw.reviewCount === "number" && Number.isFinite(raw.reviewCount)
        ? raw.reviewCount
        : 0,
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
  };
}

export async function fetchRecentTrainers(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.trainee.recentTrainers);
  // Backend replies `{ status, data: [...] }`; reading `.result` alone always yielded `[]`.
  return dedupeRowsById(extractApiArray(res.data));
}

export type PersonalizedReason =
  | "past_session_repeat"
  | "past_session_same_category"
  | "guest_view"
  | "guest_favorite"
  | "recently_viewed"
  | "online_now";

export type PersonalizedFeedRow = {
  trainer_id: string;
  reasons: PersonalizedReason[];
  primary_reason?: PersonalizedReason;
  repeat_count: number;
};

export type PersonalizedFeedResult = {
  for_you: Record<string, unknown>[];
  reasoning: PersonalizedFeedRow[];
};

export async function fetchPersonalizedFeed(params: {
  limit?: number;
  recentTrainerIds?: string[];
}): Promise<PersonalizedFeedResult> {
  const res = await apiClient.get(API_ROUTES.trainee.personalizedFeed, {
    params: {
      limit: params.limit ?? 12,
      recentTrainerIds: params.recentTrainerIds?.length
        ? params.recentTrainerIds.join(",")
        : undefined,
    },
  });
  const raw = (res.data?.data ?? res.data?.result ?? res.data ?? {}) as {
    for_you?: unknown;
    reasoning?: unknown;
  };
  return {
    for_you: Array.isArray(raw.for_you)
      ? dedupeTrainersById(raw.for_you as Record<string, unknown>[])
      : [],
    reasoning: Array.isArray(raw.reasoning)
      ? (raw.reasoning as PersonalizedFeedRow[])
      : [],
  };
}

export async function fetchGuestSeededTrainers(limit = 12): Promise<Record<string, unknown>[]> {
  const res = await apiClient.get(API_ROUTES.trainee.guestSeededTrainers, {
    params: { limit },
  });
  const raw = res.data?.data ?? res.data?.result ?? res.data ?? [];
  return Array.isArray(raw)
    ? dedupeTrainersById(raw as Record<string, unknown>[])
    : [];
}

export async function postAcceptFriendRequest(requestId: string): Promise<any> {
  const res = await apiClient.post(API_ROUTES.user.acceptFriendRequest, { requestId });
  return res.data;
}

export async function postRejectFriendRequest(requestId: string): Promise<any> {
  const res = await apiClient.post(API_ROUTES.user.rejectFriendRequest, { requestId });
  return res.data;
}

export async function postSendFriendRequest(receiverId: string): Promise<any> {
  const res = await apiClient.post(API_ROUTES.user.sendFriendRequest, { receiverId });
  return res.data;
}

export async function postCancelFriendRequest(receiverId: string): Promise<any> {
  const res = await apiClient.post(API_ROUTES.user.cancelFriendRequest, { receiverId });
  return res.data;
}

export async function postRemoveFriend(friendId: string): Promise<any> {
  const res = await apiClient.post(API_ROUTES.user.removeFriend, { friendId });
  return res.data;
}

export async function fetchNotifications(page = 1, limit = 20): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.notifications.list, {
    params: { page, limit },
  });
  const body = res.data as Record<string, unknown>;
  /** Backend: `{ status, data: Notification[] }` — see `notificationsController.getNotifications`. */
  const list = body?.data ?? body?.result ?? body?.notifications;
  if (Array.isArray(list)) return dedupeRowsById(list);
  return [];
}

/** Mark first page of unread inbox items read — same contract as web `PATCH /notifications/update` + `{ page }`. */
export async function patchNotificationsMarkRead(page = 1): Promise<void> {
  await apiClient.patch(API_ROUTES.notifications.update, { page });
}

/** Web `transaction.api.js` uses `GET /user/booking-list-by-id` for the transactions sidebar table. */
export async function fetchBookingTransactions(params?: {
  page?: number;
  limit?: number;
}): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.bookingListById, {
    params: { page: params?.page ?? 1, limit: params?.limit ?? 500 },
  });
  const inner = (res.data as any)?.data;
  const rows = inner?.result ?? inner?.data ?? res.data?.result;
  if (Array.isArray(rows)) return dedupeRowsById(rows);
  return [];
}

export async function postInviteFriendEmail(
  userEmail: string,
  targetAccountType?: "Trainer" | "Trainee"
): Promise<void> {
  await apiClient.post(API_ROUTES.user.inviteFriend, {
    user_email: userEmail.toLowerCase().trim(),
    ...(targetAccountType ? { targetAccountType } : {}),
  });
}

export type BookingReminderCadence = "standard" | "minimal" | "aggressive" | "off";

export type {
  UserNotificationPrefs,
} from "../../settings/lib/settingsReaders";
export { readNotificationPrefs } from "../../settings/lib/settingsReaders";
import type { UserNotificationPrefs } from "../../settings/lib/settingsReaders";

export async function patchUserNotificationSettings(
  notifications: UserNotificationPrefs
): Promise<void> {
  await apiClient.patch(API_ROUTES.user.updateNotificationsSettings, { notifications });
}

export async function postAccountPrivacy(isPrivate: boolean): Promise<void> {
  await apiClient.post(API_ROUTES.user.updateAccountPrivacy, { isPrivate });
}

export type ProfileUpdate = Partial<{
  fullname: string;
  /** YYYY-MM or YYYY-MM-DD — month+year UI sends YYYY-MM-01 */
  date_of_birth: string;
  bio: string;
  time_zone: string;
  preferred_locale: string;
  category: string;
  hourly_rate: string;
  extraInfo: Record<string, unknown>;
}>;

/**
 * Web parity: trainer profile updates go through `PUT /trainer/profile`; trainee profile
 * updates go through `PUT /trainee/profile`. Both routes spread the body into the user doc.
 */
export async function putProfile(accountType: "Trainer" | "Trainee", body: ProfileUpdate): Promise<void> {
  const url = accountType === "Trainer" ? API_ROUTES.trainer.profile : API_ROUTES.trainee.profile;
  await apiClient.put(url, body);
}

/** Mobile number changes use the dedicated route `POST /user/update-mobile-number` (same as web). */
export async function postUpdateMobileNumber(mobile_no: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.updateMobileNumber, { mobile_no });
}

/**
 * Web parity Contact Us / Write Us submission. Backend reads `description` (not `message`)
 * and accepts optional sender identity fields.
 */
export type WriteUsPayload = {
  name?: string;
  email?: string;
  phone_number?: string;
  subject: string;
  description: string;
};

export async function postWriteUs(payload: WriteUsPayload): Promise<void> {
  await apiClient.post(API_ROUTES.user.writeUs, payload);
}

export type FeedbackType = "issue" | "idea" | "praise" | "other";

export type FeedbackPayload = {
  type: FeedbackType;
  message: string;
  anonymous: boolean;
  platform: "ios" | "android";
  appVersion?: string;
  screen?: string;
  screenshot?: { uri: string; mimeType: string; name: string } | null;
};

/** Multipart so the optional screenshot rides in the same request (5MB cap server-side). */
export async function postFeedback(payload: FeedbackPayload): Promise<void> {
  const form = new FormData();
  form.append("type", payload.type);
  form.append("message", payload.message);
  form.append("anonymous", String(payload.anonymous));
  form.append("platform", payload.platform);
  if (payload.appVersion) form.append("app_version", payload.appVersion);
  if (payload.screen) form.append("page_url", payload.screen);
  if (payload.screenshot) {
    const { uri, mimeType, name } = payload.screenshot;
    // @ts-expect-error — RN FormData accepts the { uri, name, type } shape.
    form.append("screenshot", { uri, name, type: mimeType });
  }
  await apiClient.post(API_ROUTES.user.feedback, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 30_000,
  });
}

/**
 * Web parity "Raise concern" — used for both "Report a technical issue" and "Request a refund".
 * Tied to a specific booking via `booking_id`.
 */
export type RaiseConcernReason =
  | "Technical issue"
  | "Request for Refund"
  | "Session report";

export type RaiseConcernPayload = {
  name?: string;
  email?: string;
  phone_number?: string;
  reason: RaiseConcernReason;
  subject: string;
  description: string;
  /** `"Yes"` / `"No"` — only meaningful when reason is "Technical issue". */
  is_releted_to_refund?: "Yes" | "No";
  booking_id: string;
};

export async function postRaiseConcern(payload: RaiseConcernPayload): Promise<void> {
  await apiClient.post(API_ROUTES.user.raiseConcern, payload);
}

export async function fetchMyRaiseConcerns(): Promise<any[]> {
  try {
    const res = await apiClient.get(API_ROUTES.user.myRaiseConcerns);
    const body = (res.data as any)?.data ?? res.data?.result;
    return Array.isArray(body) ? body : [];
  } catch {
    return [];
  }
}

export async function fetchMyReferrals(): Promise<any[]> {
  try {
    const res = await apiClient.get(API_ROUTES.user.myReferrals);
    const body = (res.data as any)?.data ?? res.data?.result;
    return Array.isArray(body) ? body : [];
  } catch {
    return [];
  }
}

export type BrowseTrainersParams = {
  search?: string;
  /** @deprecated Use `categories` */
  category?: string;
  /** Comma-separated sport/category labels */
  categories?: string;
  minRating?: number;
  minHourlyRate?: number;
  maxHourlyRate?: number;
  sortBy?: "name" | "rating" | "hourly_rate" | "hourly_rate_desc" | "next_available";
  onlineOnly?: boolean;
  hasSlotsOnly?: boolean;
  page?: number;
  limit?: number;
  /** Trainee IANA timezone — directory returns today-only slot counts in this zone. */
  traineeTimeZone?: string;
  /** Single-trainer lookup (rebook / deep link). */
  trainerId?: string;
};

export async function fetchTrainersWithSlots(params?: BrowseTrainersParams): Promise<any[]> {
  const query: Record<string, string> = {};
  if (params?.search?.trim()) query.search = params.search.trim();
  const cats = params?.categories?.trim() || params?.category?.trim();
  if (cats) query.categories = cats;
  if (params?.minRating != null && params.minRating > 0) {
    query.minRating = String(params.minRating);
  }
  if (params?.minHourlyRate != null && params.minHourlyRate > 0) {
    query.minHourlyRate = String(params.minHourlyRate);
  }
  if (params?.maxHourlyRate != null && params.maxHourlyRate > 0) {
    query.maxHourlyRate = String(params.maxHourlyRate);
  }
  if (params?.sortBy) query.sortBy = params.sortBy;
  if (params?.onlineOnly) query.onlineOnly = "1";
  if (params?.hasSlotsOnly) query.hasSlotsOnly = "1";
  if (params?.page) query.page = String(params.page);
  if (params?.limit) query.limit = String(params.limit);
  if (params?.traineeTimeZone?.trim()) {
    query.traineeTimeZone = params.traineeTimeZone.trim();
  }
  if (params?.trainerId) query.trainerId = params.trainerId;

  const res = await apiClient.get(API_ROUTES.trainee.getTrainersWithSlots, { params: query });
  const body = res.data as Record<string, unknown>;
  /** Backend: `{ status, data: Trainer[] }` — see `traineeController.getSlotsOfAllTrainers`. */
  const rows = body?.data ?? body?.result;
  if (!Array.isArray(rows)) return [];

  const filtered = rows.filter((row) => {
    const r = row as Record<string, unknown>;
    if (r.isVerified === true) return true;
    const status = String(r.status ?? "").toLowerCase();
    if (status !== "approved") return false;
    const tv = r.trainer_verification as Record<string, unknown> | undefined;
    const step = String(tv?.onboarding_step ?? "");
    if (step === "completed") return true;
    return step === "account_created" && !tv?.submitted_for_review_at;
  });
  return dedupeTrainersById(filtered);
}

export type TrainerScheduleDay = {
  day: string;
  slots: { start_time: string; end_time: string }[];
};

export async function fetchTrainerSlots(): Promise<TrainerScheduleDay[]> {
  const res = await apiClient.get(API_ROUTES.trainer.getSlots);
  const root = (res.data as any)?.data ?? (res.data as any)?.result ?? res.data;
  const avail = root?.available_slots;
  if (Array.isArray(avail)) return avail as TrainerScheduleDay[];
  return [];
}

/** POST `/trainer/update-slots` — same payload as web `updateSchedulingSlots`. */
export async function postTrainerSlots(payload: TrainerScheduleDay[]): Promise<void> {
  await apiClient.post(API_ROUTES.trainer.updateSlots, { available_slots: payload });
}

/** Normalize locker/list API bodies (`{ data }`, `{ result }`, or bare array). */
function extractApiArray(body: unknown): any[] {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== "object") return [];
  const root = body as Record<string, unknown>;
  const nested = root.data ?? root.result ?? root.items;
  if (Array.isArray(nested)) return nested;
  if (nested && typeof nested === "object") {
    const obj = nested as Record<string, unknown>;
    if (Array.isArray(obj.groups)) return obj.groups;
    const inner = obj.data ?? obj.result ?? obj.groups;
    if (Array.isArray(inner)) return inner;
  }
  return [];
}

export type ReportsPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
};

export type ReportsGetAllResult = {
  groups: any[];
  pagination: ReportsPagination;
};

function parseReportsGetAll(body: unknown): ReportsGetAllResult {
  const groups = extractApiArray(body);
  let pagination: ReportsPagination = {
    page: 1,
    limit: 20,
    total: groups.reduce(
      (n, g) => n + (Array.isArray(g?.report) ? g.report.length : 0),
      0
    ),
    totalPages: 1,
    hasMore: false,
  };
  if (body && typeof body === "object") {
    const root = body as Record<string, unknown>;
    const nested = (root.data ?? root.result) as Record<string, unknown> | undefined;
    const p =
      (nested && typeof nested === "object"
        ? (nested.pagination as Partial<ReportsPagination> | undefined)
        : undefined) ||
      (root.pagination as Partial<ReportsPagination> | undefined);
    if (p) {
      const page = Math.max(1, Number(p.page) || 1);
      const limit = Math.max(1, Number(p.limit) || 20);
      const total = Math.max(0, Number(p.total) || 0);
      const totalPages =
        Number(p.totalPages) || (total > 0 ? Math.ceil(total / limit) : 0);
      pagination = {
        page,
        limit,
        total,
        totalPages,
        hasMore: typeof p.hasMore === "boolean" ? p.hasMore : page < totalPages,
      };
    }
  }
  return { groups, pagination };
}

/** POST `/report/get-all` — day-grouped reports (paginated). */
export async function postReportsGetAll(
  params?: {
    trainee_id?: string;
    page?: number;
    limit?: number;
    recordings_only?: boolean;
  }
): Promise<ReportsGetAllResult> {
  const res = await apiClient.post(API_ROUTES.report.getAll, params ?? {});
  return parseReportsGetAll(res.data);
}

/** POST `/common/get-clips` — nested category → subcategory groups. */
export async function postMyClipsGrouped(params?: { trainee_id?: string }) {
  const { postMyClipsNested } = await import("../../clips/api/clipsApi");
  return postMyClipsNested(params);
}

/** POST `/common/get-shared-clips` — grouped by sharer name. */
export async function postSharedClipsGrouped() {
  const { postSharedClipsBySharer } = await import("../../clips/api/clipsApi");
  return postSharedClipsBySharer();
}

/** POST `/common/get-library-clips` — NetQwix library nested groups. */
export async function postLibraryClipsGrouped() {
  const { postLibraryClipsNested } = await import("../../clips/api/clipsApi");
  return postLibraryClipsNested();
}

/** Server-derived renewal setting; one concept for card and wallet plans. */
export type StorageAutopay = {
  enabled: boolean;
  method: "card" | "wallet" | "none";
  nextChargeAt: string | null;
  amountCents: number | null;
  /** The user may flip it (card = resume/cancel, wallet = opt-in). False for Free/admin/one-time. */
  canToggle: boolean;
};

export type ContinuePromptKind = "payment_failed" | "autopay_failed" | "ending" | "renews_soon" | "ended";

/** "Continue your plan" moment decided by the server; the app only decides when to show it. */
export type StorageContinuePrompt = {
  kind: ContinuePromptKind;
  endsAt: string | null;
  daysLeft: number | null;
  /** Server-written wording ("in 5 days", "tomorrow", "today", "soon", "" when ended). Render it; do not recompute. */
  timeLeftPhrase?: string;
  autopay: boolean;
  autopayMethod: StorageAutopay["method"];
  /** Stable per billing period / failure streak: keys the once-a-day and per-period caps. */
  periodKey: string;
};

/** Per-plan trainer analytics entitlements from `GET /user/storage` (absent on older servers). */
export type PlanAnalyticsFeatures = {
  trend?: boolean;
  funnel?: boolean;
  fullLapsedList?: boolean;
  earningsSeries?: boolean;
  breakdown?: boolean;
  lessonValue?: boolean;
  topStudents?: boolean;
  csv?: boolean;
  outlook?: boolean;
};

export type PlanAnalytics = {
  level?: "basic" | "standard" | "advanced" | "full";
  historyDays?: number;
  earningsSeriesMonths?: number;
  csvMonths?: number;
  features?: PlanAnalyticsFeatures;
};

export type StoragePlanInfo = {
  planId: string;
  planLabel: string;
  recordingEnabled?: boolean;
  recordingQualityLabel?: string | null;
  recordingMaxHeight?: number;
  quotaBytes: number;
  usedBytes: number;
  /** Server-derived situation; render from this instead of re-deriving thresholds. */
  state?: "ok" | "warning" | "critical" | "over_quota" | "past_due" | "canceling";
  actions?: {
    canUpgrade: boolean;
    canCancel: boolean;
    canResume: boolean;
    uploadsBlocked: boolean;
    canManageBilling?: boolean;
  };
  /** ISO end of the 7-day payment grace window; only set while `state` is past_due. */
  graceEndsAt?: string | null;
  /** Lower-tier change that takes effect at the next renewal. */
  scheduledChange?: {
    plan: string;
    planLabel: string;
    interval: string | null;
    at: string | null;
    quotaBytes: number | null;
  } | null;
  autopay?: StorageAutopay;
  continuePrompt?: StorageContinuePrompt | null;
  /** When a paid plan lapsed to Free (period fields are cleared then). */
  lapsedAt?: string | null;
  lapsedPlan?: string | null;
  maxClipFileBytes?: number;
  entitlements?: Record<string, unknown>;
  /** Every trainer. Not tied to locker plan or toolsPack. */
  practiceToolsAllowed?: boolean;
  fairUse?: {
    level?: "ok" | "warning" | "critical";
    message?: string | null;
    oversizedCandidate?: boolean;
  };
  marketingFeatures?: string[];
  role?: string;
  billingInterval: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  renews?: boolean;
  willRevertToFree?: boolean;
  /** Locker Stripe status: active | past_due | canceled | null */
  billingStatus?: "active" | "past_due" | "canceled" | null;
  paymentMethods?: Array<"card" | "wallet">;
  /** How the current plan was last paid for ("admin" = granted, nothing billed). */
  lastPaymentMethod?: string | null;
  /** ISO code of every price in this response. */
  currency?: string;
  plans: {
    id: string;
    label: string;
    quotaBytes: number;
    monthlyPrice: number;
    yearlyPrice: number;
    yearlySavingsPercent: number;
    recordingEnabled?: boolean;
    recordingQualityLabel?: string | null;
    recordingMaxHeight?: number;
    marketingFeatures?: string[];
    entitlements?: Record<string, unknown>;
    /** Trainer analytics this plan unlocks. Missing on older servers. */
    analytics?: PlanAnalytics;
  }[];
};

export async function fetchStorageInfo(): Promise<StoragePlanInfo> {
  const res = await apiClient.get(API_ROUTES.user.storage);
  return (res.data?.data ?? res.data?.result ?? res.data) as StoragePlanInfo;
}

/** Stop auto-renew at period end (plan stays until then, then reverts to Free). */
export async function cancelStoragePlan(): Promise<{ ok: boolean; cancelAtPeriodEnd: boolean }> {
  const res = await apiClient.post(API_ROUTES.user.storageCancel);
  return (res.data?.data ?? res.data?.result ?? res.data) as { ok: boolean; cancelAtPeriodEnd: boolean };
}

/** Drop a pending lower-tier change and stay on the current plan. */
export async function cancelScheduledStorageChange(): Promise<{ ok: boolean; released: boolean }> {
  const res = await apiClient.post(API_ROUTES.user.storageScheduleCancel);
  return (res.data?.data ?? res.data?.result ?? res.data) as { ok: boolean; released: boolean };
}

export async function resumeStoragePlan(): Promise<{ ok: boolean; cancelAtPeriodEnd: boolean }> {
  const res = await apiClient.post(API_ROUTES.user.storageResume);
  return (res.data?.data ?? res.data?.result ?? res.data) as { ok: boolean; cancelAtPeriodEnd: boolean };
}

/** Turn auto-renew on/off. Wallet plans need a verified PIN session to turn it ON. */
export async function setStorageAutopay(
  enabled: boolean,
  pinSessionToken?: string | null
): Promise<{ ok: boolean; autopay: StorageAutopay }> {
  const res = await apiClient.post(API_ROUTES.user.storageAutopay, {
    enabled,
    ...(pinSessionToken ? { pin_session_token: pinSessionToken } : {}),
  });
  return (res.data?.data ?? res.data?.result ?? res.data) as { ok: boolean; autopay: StorageAutopay };
}

/** Stripe Customer Portal URL (update card, invoices). */
export async function createStoragePortalSession(): Promise<{ url: string }> {
  const res = await apiClient.post(API_ROUTES.user.storagePortal);
  return (res.data?.data ?? res.data?.result ?? res.data) as { url: string };
}

export async function createStorageCheckout(
  planId: string,
  interval: "monthly" | "yearly" | "one_time",
  opts?: { paymentMethod?: "card" | "wallet"; pinSessionToken?: string }
): Promise<{
  client_secret?: string;
  paymentIntentId?: string;
  subscriptionId?: string;
  ok?: boolean;
  periodEnd?: string;
  paymentMethod?: string;
  scheduledDowngrade?: boolean;
  scheduledPlan?: string;
  effectiveAt?: string;
  overQuotaBytesAfterChange?: number;
}> {
  const res = await apiClient.post(
    API_ROUTES.user.storageCheckout,
    {
      planId,
      interval,
      payment_method: opts?.paymentMethod ?? "card",
      ...(opts?.pinSessionToken ? { pin_session_token: opts.pinSessionToken } : {}),
    },
    { headers: idempotencyHeaders(stableIdempotencyKey("storage-checkout", planId, interval)) }
  );
  return (res.data?.data ?? res.data?.result ?? res.data) as {
    client_secret?: string;
    paymentIntentId?: string;
    subscriptionId?: string;
    ok?: boolean;
    periodEnd?: string;
    paymentMethod?: string;
    scheduledDowngrade?: boolean;
    scheduledPlan?: string;
    effectiveAt?: string;
    overQuotaBytesAfterChange?: number;
  };
}

export async function confirmStorageCheckout(opts?: {
  paymentIntentId?: string | null;
  subscriptionId?: string | null;
}): Promise<StoragePlanInfo & { ok?: boolean; status?: string }> {
  const res = await apiClient.post(
    API_ROUTES.user.storageConfirm,
    {
      payment_intent_id: opts?.paymentIntentId || undefined,
      subscription_id: opts?.subscriptionId || undefined,
    },
    {
      headers: idempotencyHeaders(
        stableIdempotencyKey(
          "storage-confirm",
          opts?.paymentIntentId || opts?.subscriptionId || newIdempotencyKey()
        )
      ),
    }
  );
  return (res.data?.data ?? res.data?.result ?? res.data) as StoragePlanInfo & {
    ok?: boolean;
    status?: string;
  };
}

/** POST `/common/trainee-clips` — trainer: clips attached to bookings, grouped by trainee user. */
export async function postTraineeClipsGrouped(): Promise<{ _id: any; clips: any[] }[]> {
  const res = await apiClient.post(API_ROUTES.common.traineeClips, {});
  return extractApiArray(res.data);
}

export async function postGetAllSavedSessions(): Promise<any[]> {
  const res = await apiClient.post(API_ROUTES.common.getAllSavedSessions, {});
  return extractApiArray(res.data);
}

/** Web `videoupload.api.js` → `POST /common/video-upload-url` (bulk clips + presigned PUT URLs). */
export type ClipUploadSignClip = {
  filename?: string;
  fileType: string;
  thumbnail: string;
  title: string;
  category: string;
  fileSizeBytes?: number;
};

export type ClipUploadSignPayload = {
  clips: ClipUploadSignClip[];
  shareOptions: {
    type: string;
    friends?: unknown;
    emails?: unknown;
  };
};

export type ClipUploadSignRow = {
  url: string;
  thumbnailURL: string;
};

export async function postClipUploadSignUrls(
  payload: ClipUploadSignPayload
): Promise<{ success?: number; results?: ClipUploadSignRow[]; message?: string }> {
  const res = await apiClient.post(API_ROUTES.common.videoUploadUrl, payload);
  return (res.data ?? {}) as { success?: number; results?: ClipUploadSignRow[]; message?: string };
}

export type ClipConfirmPayload = {
  videoKey: string;
  thumbnailKey: string;
  fileType: string;
  title: string;
  category?: string;
  category_id?: string;
  subcategory_id?: string;
  fileSizeBytes: number;
  target_user_id?: string;
  shareOptions: {
    type: string;
    friends?: string[];
    emails?: string[];
  };
};

/** Register clip in DB after S3 PUT (`POST /storage/clips/confirm`). */
export async function postClipConfirm(
  payload: ClipConfirmPayload
): Promise<{ clipId: string | null }> {
  const endpoint = payload.target_user_id
    ? API_ROUTES.storage.clipsUploadForFriend
    : API_ROUTES.storage.clipsConfirm;
  const res = await apiClient.post(endpoint, payload);
  const body = (res.data ?? {}) as {
    success?: number;
    clipId?: string | null;
    message?: string;
  };
  if (body.success !== 1) {
    throw new Error(body.message || "Failed to save clip.");
  }
  return { clipId: body.clipId ?? null };
}

/** After S3 PUT — queue server H.264 conversion (HEVC / MKV / AVI). Confirm also queues this. */
export async function enqueueClipTranscode(clipIds: string[]): Promise<void> {
  const ids = [...new Set(clipIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!ids.length) return;
  await apiClient.post(API_ROUTES.storage.clipsTranscodeEnqueue, { clipIds: ids });
}

/** After multi-clip upload for friends / email — one email with all titles. */
export async function notifyClipShareEmails(clipIds: string[]): Promise<void> {
  const ids = [...new Set(clipIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!ids.length) return;
  await apiClient.post(API_ROUTES.common.notifyClipShareEmails, { clipIds: ids });
}

/** Presign → PUT video + thumbnail → confirm (replaces `/common/video-upload-url`). */
export async function uploadLockerClip(params: {
  videoUri: string;
  videoMime: string;
  videoSizeBytes: number;
  thumbUri: string;
  title: string;
  category?: string;
  category_id?: string;
  subcategory_id?: string;
  shareOptions: ClipConfirmPayload["shareOptions"];
  targetUserId?: string;
  onVideoProgress?: (percent: number) => void;
  onThumbProgress?: (percent: number) => void;
}): Promise<{ clipId: string | null }> {
  const { putFileToPresignedUrl } = await import("../../../lib/presignedPut");
  const videoFilename = String(params.videoUri.split("/").pop() || "").trim() || undefined;

  const presignMeta = {
    targetUserId: params.targetUserId,
    shareOptions: params.shareOptions,
  };

  const videoPresign = await postClipPresignUpload({
    contentType: params.videoMime,
    filename: videoFilename,
    sizeBytes: params.videoSizeBytes,
    purpose: "clip",
    ...presignMeta,
  });
  const thumbPresign = await postClipPresignUpload({
    contentType: "image/jpeg",
    sizeBytes: 0,
    purpose: "thumbnail",
    ...presignMeta,
  });

  await putFileToPresignedUrl(
    videoPresign.uploadUrl,
    params.videoUri,
    params.videoMime,
    params.onVideoProgress
      ? ({ percent }) => params.onVideoProgress!(percent)
      : undefined
  );
  await putFileToPresignedUrl(
    thumbPresign.uploadUrl,
    params.thumbUri,
    "image/jpeg",
    params.onThumbProgress
      ? ({ percent }) => params.onThumbProgress!(percent)
      : undefined
  );

  return postClipConfirm({
    videoKey: videoPresign.key,
    thumbnailKey: thumbPresign.key,
    fileType: params.videoMime,
    title: params.title,
    category: params.category,
    category_id: params.category_id,
    subcategory_id: params.subcategory_id,
    fileSizeBytes: params.videoSizeBytes,
    target_user_id: params.targetUserId,
    shareOptions: params.shareOptions,
  }).then(async (saved) => {
    if (saved.clipId) {
      await enqueueClipTranscode([saved.clipId]).catch(() => {});
    }
    return saved;
  });
}

/** Month 2: single-clip presigned PUT (`POST /storage/clips/presign`). */
export async function postClipPresignUpload(params: {
  contentType: string;
  filename?: string;
  sizeBytes?: number;
  purpose?: "clip" | "thumbnail";
  targetUserId?: string;
  shareOptions?: ClipConfirmPayload["shareOptions"];
}): Promise<{ uploadUrl: string; key: string; mediaUrl: string; expiresIn: number }> {
  try {
    const res = await apiClient.post(API_ROUTES.storage.clipsPresign, {
      contentType: params.contentType,
      filename: params.filename,
      sizeBytes: params.sizeBytes,
      fileSizeBytes: params.sizeBytes,
      purpose: params.purpose,
      target_user_id: params.targetUserId,
      shareOptions: params.shareOptions,
    });
    const body = (res.data ?? {}) as {
      success?: number;
      uploadUrl?: string;
      key?: string;
      mediaUrl?: string;
      expiresIn?: number;
      message?: string;
    };
    if (body.success !== 1 || !body.uploadUrl || !body.mediaUrl) {
      throw new Error(body.message || "Failed to get upload URL");
    }
    return {
      uploadUrl: body.uploadUrl,
      key: body.key ?? "",
      mediaUrl: body.mediaUrl,
      expiresIn: body.expiresIn ?? 900,
    };
  } catch (e: unknown) {
    const { getApiErrorMessage } = await import("../../../lib/http/getApiErrorMessage");
    throw new Error(getApiErrorMessage(e, "Failed to get upload URL"));
  }
}

export async function postShareClipsToEmail(userEmail: string, clips: any[]): Promise<void> {
  await apiClient.post(API_ROUTES.user.shareClips, {
    user_email: userEmail.trim().toLowerCase(),
    clips,
  });
}

export async function fetchFriends(): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.friends);
  return res.data?.friends ?? res.data ?? [];
}

export async function fetchAllUsers(search?: string): Promise<any[]> {
  /**
   * Backend (`/user/get-all-users`) supports an optional `search` regex on `fullname` + `email`.
   * Used by mobile share-clips to enforce "recipients must be on NetQwix".
   */
  const res = await apiClient.get(API_ROUTES.user.getAllUsers, {
    params: search ? { search } : undefined,
  });
  return res.data?.result ?? res.data ?? [];
}

/**
 * Check whether an email belongs to a NetQwix user. Returns the matching user record
 * (or `null` if not found). The backend regex matches case-insensitively, so we filter
 * client-side for an exact email match before accepting it as a recipient.
 */
export async function setOnlineAvailability(showAsOnline: boolean): Promise<boolean> {
  try {
    // Explicit JSON string avoids empty-body Hermes/expo-fetch races on PUT.
    const payload = JSON.stringify({ showAsOnline: !!showAsOnline });
    const { data } = await apiClient.put(API_ROUTES.user.onlineAvailability, payload, {
      headers: { "Content-Type": "application/json" },
    });
    const inner = (data as { result?: Record<string, unknown> })?.result ?? data;
    if (typeof inner?.showAsOnline === "boolean") return inner.showAsOnline;
    const updatedUser = inner?.user as { showAsOnline?: boolean } | undefined;
    if (typeof updatedUser?.showAsOnline === "boolean") return updatedUser.showAsOnline;
    return !!showAsOnline;
  } catch (e) {
    throw new Error(getApiErrorMessage(e, "Could not update online status."));
  }
}

/** Keep trainer visible for instant booking while the app is backgrounded (not force-killed). */
export async function setOnlineBackgroundGrace(graceMinutes = 60): Promise<void> {
  await apiClient.put(
    API_ROUTES.user.onlineBackgroundGrace,
    { graceMinutes },
    { _skipAuthSignOut: true }
  );
}

export async function clearOnlineBackgroundGrace(): Promise<void> {
  await apiClient.delete(API_ROUTES.user.onlineBackgroundGrace, {
    _skipAuthSignOut: true,
  });
}

export async function findNetqwixUserByEmail(email: string): Promise<any | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const users = await fetchAllUsers(normalized);
  const match = users.find(
    (u: any) => typeof u?.email === "string" && u.email.toLowerCase() === normalized
  );
  return match ?? null;
}
