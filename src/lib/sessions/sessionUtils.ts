import {
  INSTANT_ACCEPT_WINDOW_MS,
  INSTANT_JOIN_AFTER_ACCEPT_MS,
  INSTANT_PHASE,
} from "./instantLessonConstants";
import { getRefundReasonI18nKey } from "./refundReasonLabels";

const EARLY_JOIN_MS = 15 * 60 * 1000;
const LATE_JOIN_MS = 15 * 60 * 1000;

/** Normalize API status strings (`booked`, `confirmed`, `confirm`, …). */
export function normalizeSessionStatus(status?: string | null): string {
  const s = (status ?? "").toLowerCase();
  if (s === "confirm" || s === "confirmed") return "confirmed";
  if (s === "booked") return "booked";
  if (s === "cancel" || s === "cancelled" || s === "canceled" || s === "declined") {
    return "cancelled";
  }
  if (s === "completed") return "completed";
  if (s === "upcoming") return "upcoming";
  return s || "booked";
}

function instantPhase(session: any): string {
  return String(session?.instant_phase ?? "").toLowerCase();
}

/** Instant lesson still waiting for trainer accept (not yet in join window). */
export function isInstantAwaitingAccept(session: any): boolean {
  if (!isInstantLesson(session)) return false;
  if (session?.accepted_at) return false;
  const phase = instantPhase(session);
  if (
    phase === INSTANT_PHASE.PENDING_JOIN ||
    phase === INSTANT_PHASE.ACTIVE ||
    phase === INSTANT_PHASE.COMPLETED
  ) {
    return false;
  }
  const status = normalizeSessionStatus(session?.status);
  return status === "booked" || phase === INSTANT_PHASE.PENDING_ACCEPT || !phase;
}

/** Session is confirmed enough to enter the join / rejoin flow. */
export function isSessionConfirmedForJoin(session: any): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "confirmed" || status === "upcoming") return true;
  if (!isInstantLesson(session)) return false;
  if (session?.accepted_at) return true;
  const phase = instantPhase(session);
  return phase === INSTANT_PHASE.PENDING_JOIN || phase === INSTANT_PHASE.ACTIVE;
}

export function isPendingBooking(session: any): boolean {
  if (isInstantLesson(session)) return isInstantAwaitingAccept(session);
  return normalizeSessionStatus(session?.status) === "booked";
}

/** Unwrap `$lookup` rows that may still be arrays after partial merges. */
export function sessionPartyRecord(
  info: unknown
): Record<string, unknown> | undefined {
  if (!info) return undefined;
  if (Array.isArray(info)) {
    const first = info[0];
    return first && typeof first === "object"
      ? (first as Record<string, unknown>)
      : undefined;
  }
  if (typeof info === "object") return info as Record<string, unknown>;
  return undefined;
}

/** Resolve socket/API ids for instant-lesson accept/decline. */
export function resolveInstantLessonIds(
  session: Record<string, unknown> | null | undefined,
  fallbackCoachId?: string
) {
  const lessonId = String(session?._id ?? session?.id ?? "");
  const trainerInfo = sessionPartyRecord(session?.trainer_info);
  const traineeInfo = sessionPartyRecord(session?.trainee_info);
  // Signed-in coach always wins — stale socket payloads must not block accept.
  const coachId = String(
    fallbackCoachId ??
      session?.trainer_id ??
      session?.coach_id ??
      session?.coachId ??
      trainerInfo?._id ??
      ""
  );
  const traineeId = String(
    session?.trainee_id ??
      session?.traineeId ??
      traineeInfo?._id ??
      traineeInfo?.id ??
      ""
  );
  return { lessonId, coachId, traineeId };
}

export function isInstantLesson(session: any): boolean {
  if (typeof session?.is_instant === "boolean") return session.is_instant;
  /** Scheduled bookings always have slot times or ISO start/end. */
  if (session?.session_start_time || session?.session_end_time) return false;
  if (session?.start_time && session?.end_time && session?.time_zone) return false;
  return !session?.time_zone && !session?.session_start_time && !session?.session_end_time;
}

function parseYmdHm(
  bookedDate: string | Date | undefined,
  hm: string | undefined
): Date | null {
  if (!bookedDate || !hm) return null;
  try {
    const d = new Date(bookedDate);
    const [h, m] = String(hm).split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0);
  } catch {
    return null;
  }
}

export function getSessionStart(session: any): Date | null {
  // Prefer absolute ISO timestamps — local YMD+HM rebuilds are timezone-skewed
  // and can falsely mark a future booking as already started (blocks Confirm).
  for (const key of ["start_time", "session_start_at", "booked_start_at"] as const) {
    const raw = session?.[key];
    if (!raw) continue;
    const d = new Date(raw);
    if (Number.isFinite(d.getTime())) return d;
  }
  return (
    parseYmdHm(session?.booked_date, session?.session_start_time) ??
    (session?.booked_date ? new Date(session.booked_date) : null)
  );
}

/** Whether the session start falls on the local calendar day. */
export function isSessionToday(session: any, now = new Date()): boolean {
  const start = getSessionStart(session);
  if (!start) return false;
  return (
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate()
  );
}

export function getSessionEnd(session: any): Date | null {
  if (session?.actual_end_at) {
    const actual = new Date(session.actual_end_at);
    if (Number.isFinite(actual.getTime())) return actual;
  }
  if (session?.end_time) {
    const d = new Date(session.end_time);
    if (Number.isFinite(d.getTime())) return d;
  }
  return parseYmdHm(session?.booked_date, session?.session_end_time);
}

/** Original booked window end (ignores early-end truncation of `end_time`). */
export function getBookedWindowEnd(session: any): Date | null {
  const start = getSessionStart(session);
  const slotStart = parseYmdHm(session?.booked_date, session?.session_start_time);
  const slotEnd = parseYmdHm(session?.booked_date, session?.session_end_time);
  if (start && slotStart && slotEnd) {
    let durationMs = slotEnd.getTime() - slotStart.getTime();
    if (durationMs < 0) durationMs += 24 * 60 * 60 * 1000;
    return new Date(start.getTime() + durationMs);
  }
  if (session?.end_time && !session?.actual_end_at) {
    const d = new Date(session.end_time);
    if (Number.isFinite(d.getTime())) return d;
  }
  return slotEnd ?? null;
}

export function hasViewerAckedEarlyEnd(session: any, isTrainer: boolean): boolean {
  const raw = isTrainer
    ? session?.early_end_trainer_ack_at
    : session?.early_end_trainee_ack_at;
  return !!raw;
}

export type LessonEndBlock = "not_started" | "not_both_joined";

/**
 * Why this lesson cannot be marked as ended yet, or null when it can. Mirrors the
 * API's `lessonEndRefusal`: it has started (instant lessons have no start check)
 * and both sides have joined it.
 */
export function lessonEndBlock(
  session: any,
  bothJoined: boolean,
  now = new Date()
): LessonEndBlock | null {
  if (!isInstantLesson(session)) {
    const start = getSessionStart(session);
    if (start && now.getTime() < start.getTime()) return "not_started";
  }
  return bothJoined ? null : "not_both_joined";
}

/** Show "session ended?" actions in the Confirmed tab during an active booked window. */
export function canPromptEarlySessionEnd(
  session: any,
  isTrainer: boolean,
  now = new Date()
): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled") return false;
  if (isPendingBooking(session)) return false;
  if (!isSessionConfirmedForJoin(session)) return false;

  const bookedEnd = getBookedWindowEnd(session);
  if (!bookedEnd) return false;
  const nowMs = now.getTime();
  if (nowMs >= bookedEnd.getTime() + LATE_JOIN_MS) return false;

  const start = getSessionStart(session);
  if (!start) return false;

  // A lesson that already ended can still be acknowledged.
  if (session?.actual_end_at) {
    const sessionStarted =
      !!session?.both_joined_at ||
      !!session?.first_joined_at ||
      nowMs >= start.getTime() - EARLY_JOIN_MS;
    return sessionStarted && !hasViewerAckedEarlyEnd(session, isTrainer);
  }

  if (lessonEndBlock(session, !!session?.both_joined_at, now)) return false;
  return nowMs < bookedEnd.getTime();
}

export function isEarlyEndedWithinBookedWindow(session: any, now = new Date()): boolean {
  if (!session?.actual_end_at) return false;
  const bookedEnd = getBookedWindowEnd(session);
  if (!bookedEnd) return false;
  return now.getTime() <= bookedEnd.getTime() + LATE_JOIN_MS;
}

/** True when the lesson has ended (early hang-up, completed phase, or past window). */
export function isLessonEffectivelyEnded(session: any, now = new Date()): boolean {
  if (session?.actual_end_at) return true;
  const phase = String(session?.instant_phase ?? "").toLowerCase();
  if (phase === INSTANT_PHASE.COMPLETED || phase === "completed") return true;
  /** Use server `end_time` only — not display `session_end_time` strings (TZ skew). */
  if (session?.end_time) {
    const end = new Date(session.end_time);
    if (Number.isFinite(end.getTime()) && now.getTime() > end.getTime() + LATE_JOIN_MS) {
      return true;
    }
  }
  return false;
}

/** Website session clocks are 12-hour (`en-US`). Don't follow the phone's 24-hour setting. */
const SESSION_CLOCK_12: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
};

export function formatClock12(d: Date): string {
  return d.toLocaleTimeString("en-US", SESSION_CLOCK_12);
}

/** Display "14:00" / "14:00:00" as "2:00 PM". Leaves AM/PM labels unchanged. */
export function formatHm12(label: string): string {
  const s = String(label ?? "").trim();
  if (!s || /[ap]m/i.test(s)) return s;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return s;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return s;
  const d = new Date();
  d.setHours(h, min, 0, 0);
  return formatClock12(d);
}

export function formatSessionWhen(session: any): { dateLabel: string; timeLabel: string } {
  const start = getSessionStart(session);
  const end = getSessionEnd(session);
  if (!start) {
    const raw = session?.booked_date;
    return {
      dateLabel: raw ? String(raw).slice(0, 10) : "—",
      timeLabel:
        session?.session_start_time && session?.session_end_time
          ? `${formatHm12(String(session.session_start_time))} – ${formatHm12(String(session.session_end_time))}`
          : "",
    };
  }
  const dateLabel = start.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const timeLabel = end
    ? `${formatClock12(start)} – ${formatClock12(end)}`
    : formatClock12(start);
  return { dateLabel, timeLabel };
}

/** The other person on a booking: the populated profile first, the raw id field as a fallback. */
export function sessionPeer(session: any, viewerIsTrainer: boolean): any {
  return viewerIsTrainer
    ? session?.trainee_info ?? session?.trainee_id
    : session?.trainer_info ?? session?.trainer_id;
}

/** One line for a lesson in a list: date with year, clock times, instant marker. */
export function formatSessionLabel(session: any): string {
  if (!session) return "Session";
  const d = session.booked_date ? new Date(session.booked_date) : null;
  const datePart = d
    ? d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "—";
  // Without both times the formatter would fall back to midnight of the booked date.
  const time =
    session.start_time && session.end_time ? ` · ${formatSessionWhen(session).timeLabel}` : "";
  const instant = session.is_instant ? " · Instant lesson" : "";
  return `${datePart}${time}${instant}`;
}

export function getInstantAcceptDeadlineMs(session: any): number | null {
  if (!isInstantLesson(session) || !isPendingBooking(session)) return null;
  const raw = session?.accept_deadline_at ?? session?.acceptDeadlineAt;
  if (!raw) return null;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function getInstantJoinDeadlineMs(session: any): number | null {
  if (!isInstantLesson(session)) return null;
  if (isInstantAwaitingAccept(session)) return null;
  const raw = session?.join_deadline_at ?? session?.joinDeadlineAt;
  if (!raw) return null;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function resolveAcceptDeadlineMs(session: any): number | null {
  const fromApi = getInstantAcceptDeadlineMs(session);
  if (fromApi != null) return fromApi;
  const requested = session?.requested_at ?? session?.createdAt;
  if (!requested) return null;
  const ms = new Date(requested).getTime();
  return Number.isFinite(ms) ? ms + INSTANT_ACCEPT_WINDOW_MS : null;
}

function resolveJoinDeadlineMs(session: any): number | null {
  const fromApi = getInstantJoinDeadlineMs(session);
  if (fromApi != null) return fromApi;
  const acceptedAt = session?.accepted_at ? new Date(session.accepted_at).getTime() : NaN;
  if (!Number.isFinite(acceptedAt)) return null;
  return acceptedAt + INSTANT_JOIN_AFTER_ACCEPT_MS;
}

/** Instant request still within trainer accept window. */
export function isInstantAcceptExpired(session: any, now = new Date()): boolean {
  if (!isInstantLesson(session) || !isPendingBooking(session)) return false;
  const deadline = resolveAcceptDeadlineMs(session);
  if (deadline == null) return false;
  return now.getTime() > deadline;
}

/** Instant lesson has started (both parties joined or server marked ACTIVE). */
export function isInstantLessonLive(session: any, now = new Date()): boolean {
  if (!isInstantLesson(session)) return false;
  if (isLessonEffectivelyEnded(session, now)) return false;
  if (session?.both_joined_at) return true;
  if (session?.first_joined_at) return true;
  const phase = String(session?.instant_phase ?? "").toUpperCase();
  return phase === "ACTIVE";
}

/** Scheduled end of an instant lesson (duration / end_time), with late rejoin buffer.
 *  Falls back to `accepted_at + duration` so trainers can rejoin even when the
 *  server hasn't stamped `both_joined_at` / `start_time` yet. */
export function getInstantLessonEndMs(session: any): number | null {
  if (!isInstantLesson(session)) return null;
  const end = getSessionEnd(session);
  if (end) return end.getTime() + LATE_JOIN_MS;
  const start = getSessionStart(session);
  const durationMin = Number(session?.duration ?? session?.lesson_duration);
  if (start && Number.isFinite(durationMin) && durationMin > 0) {
    return start.getTime() + durationMin * 60 * 1000 + LATE_JOIN_MS;
  }
  const acceptedAtMs = session?.accepted_at
    ? new Date(session.accepted_at).getTime()
    : NaN;
  if (Number.isFinite(acceptedAtMs) && Number.isFinite(durationMin) && durationMin > 0) {
    return acceptedAtMs + durationMin * 60 * 1000 + LATE_JOIN_MS;
  }
  const firstJoinMs = session?.first_joined_at
    ? new Date(session.first_joined_at).getTime()
    : NaN;
  if (Number.isFinite(firstJoinMs) && Number.isFinite(durationMin) && durationMin > 0) {
    return firstJoinMs + durationMin * 60 * 1000 + LATE_JOIN_MS;
  }
  return null;
}

/** Instant lesson past join window after coach accepted (first join only). */
export function isInstantJoinExpired(session: any, now = new Date()): boolean {
  if (!isInstantLesson(session)) return false;
  if (isInstantLessonLive(session)) {
    const endMs = getInstantLessonEndMs(session);
    if (endMs != null) return now.getTime() > endMs;
    return false;
  }
  if (!isSessionConfirmedForJoin(session)) return false;
  const deadline = resolveJoinDeadlineMs(session);
  if (deadline == null) return false;
  return now.getTime() > deadline;
}

/** Hide from upcoming/confirmed lists (accept or join window elapsed). */
export function isInstantExpiredForLists(session: any, now = new Date()): boolean {
  if (isInstantLessonLive(session)) {
    const endMs = getInstantLessonEndMs(session);
    if (endMs == null) return false;
    return now.getTime() > endMs;
  }
  /** Accepted-but-not-yet-joined instant lessons should remain visible in the
   *  Confirmed tab for their full duration window so the trainer can rejoin. */
  if (
    isInstantLesson(session) &&
    session?.accepted_at &&
    isSessionConfirmedForJoin(session)
  ) {
    const endMs = getInstantLessonEndMs(session);
    if (endMs != null) return now.getTime() > endMs;
  }
  return isInstantAcceptExpired(session, now) || isInstantJoinExpired(session, now);
}

/** Dashboard “pending booking” — trainer must respond or trainee awaits coach. */
export function shouldShowInDashboardPending(session: any, now = new Date()): boolean {
  if (!isPendingBooking(session)) return false;
  if (isInstantLesson(session) && isInstantAcceptExpired(session, now)) return false;
  // Scheduled: hide once start has passed (backend also auto-cancels).
  if (!isInstantLesson(session)) {
    const start = getSessionStart(session);
    if (start && start.getTime() <= now.getTime()) return false;
  }
  return true;
}

/** Trainer dashboard “Session requests” — pending rows still actionable. */
export function shouldShowInDashboardRequests(session: any, now = new Date()): boolean {
  return shouldShowInDashboardPending(session, now);
}

/**
 * Pending scheduled siblings that would be auto-cancelled on confirm
 * (backend first-confirm-wins + SCHEDULED_BOOKING_BUFFER_MS).
 * Keep in sync with netqwix_frontend_v2 `countOverlappingPendingSessions`.
 */
export function countOverlappingPendingSessions(
  target: any,
  all: any[],
  bufferMs = 15 * 60 * 1000
): number {
  if (isInstantLesson(target)) return 0;
  const tStart = getSessionStart(target)?.getTime();
  const tEnd = getSessionEnd(target)?.getTime();
  if (tStart == null || tEnd == null) return 0;
  const targetId = String(target._id ?? target.id ?? "");
  let n = 0;
  for (const row of all) {
    const id = String(row._id ?? row.id ?? "");
    if (!id || id === targetId || isInstantLesson(row)) continue;
    if (!isPendingBooking(row)) continue;
    const s = getSessionStart(row)?.getTime();
    const e = getSessionEnd(row)?.getTime();
    if (s == null || e == null) continue;
    if (s < tEnd + bufferMs && e > tStart - bufferMs) n += 1;
  }
  return n;
}

/** Trainer/trainee dashboard “Upcoming” preview (non-active, non-pending). */
export function shouldShowInDashboardUpcoming(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (isPendingBooking(session)) return false;
  if (status === "cancelled" || status === "completed") return false;
  if (isInstantExpiredForLists(session, now)) return false;
  if (isSessionInProgress(session, now)) return false;

  if (!isInstantLesson(session)) {
    const end = getSessionEnd(session);
    const start = getSessionStart(session);
    if (end || start) {
      const endMs = (end ?? start)!.getTime() + LATE_JOIN_MS;
      if (now.getTime() > endMs) return false;
    }
  }

  return true;
}

/** Cancelled, completed, or client-detectable expired (before API refresh). */
export function isSessionTerminalForUI(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled" || status === "completed") return true;
  if (isInstantLesson(session) && isInstantLessonLive(session)) {
    const endMs = getInstantLessonEndMs(session);
    if (endMs == null) return false;
    return now.getTime() > endMs;
  }
  return isInstantExpiredForLists(session, now);
}

/** i18n key for list cards and detail banners (`sessions.outcome.*`). */
export function getSessionOutcomeI18nKey(session: any, now = new Date()): string | null {
  const refundReason =
    session?._refund?.reason ??
    session?.refund_reason ??
    session?.refundReason ??
    null;
  const fromReason = getRefundReasonI18nKey(refundReason);
  if (fromReason) return fromReason;

  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled") {
    return "sessions.outcome.cancelled";
  }

  if (isInstantAcceptExpired(session, now)) {
    return "sessions.outcome.acceptExpired";
  }
  if (isInstantJoinExpired(session, now)) {
    return "sessions.outcome.joinExpired";
  }

  const phase = String(session?.instant_phase ?? "").toLowerCase();
  if (phase === "cancelled") {
    return "sessions.outcome.cancelled";
  }

  return null;
}

/**
 * True only while inside the original booked window (no late-rejoin grace).
 * Use for floating “lesson in progress” banners so they hide when the clock hits end.
 */
export function isWithinBookedLessonWindow(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled" || status === "completed") return false;
  if (session?.actual_end_at) return false;

  const bookedEnd = getBookedWindowEnd(session);
  if (bookedEnd) {
    const start = getSessionStart(session);
    if (start && now.getTime() < start.getTime()) return false;
    return now.getTime() < bookedEnd.getTime();
  }

  if (isInstantLesson(session)) {
    const durationMin = Number(session?.duration ?? session?.lesson_duration);
    const start = getSessionStart(session);
    let anchorMs = start?.getTime() ?? NaN;
    if (!Number.isFinite(anchorMs) && session?.accepted_at) {
      anchorMs = new Date(session.accepted_at).getTime();
    }
    if (!Number.isFinite(anchorMs) && session?.first_joined_at) {
      anchorMs = new Date(session.first_joined_at).getTime();
    }
    if (Number.isFinite(anchorMs) && Number.isFinite(durationMin) && durationMin > 0) {
      return now.getTime() < anchorMs + durationMin * 60 * 1000;
    }
  }

  return false;
}

/** Whether a session is currently in its live / rejoinable window (dashboard “Active”). */
export function isSessionInProgress(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled" || status === "completed") return false;
  if (isLessonEffectivelyEnded(session, now)) return false;

  if (isInstantLesson(session)) {
    if (isPendingBooking(session)) return false;
    if (isInstantLessonLive(session, now)) return true;
    if (canJoinSession(session, now)) return true;
    return canRejoinLesson(session, now);
  }

  if (!session?.booked_date || !session?.start_time || !session?.end_time) {
    return canRejoinLesson(session, now);
  }

  const start = getSessionStart(session);
  const end = getSessionEnd(session);
  if (start && end) {
    const nowMs = now.getTime();
    if (nowMs >= start.getTime() && nowMs <= end.getTime()) return true;
    return canRejoinLesson(session, now);
  }

  try {
    const nowMs = now.getTime();
    const [sh, sm] = String(session.start_time).split(":").map(Number);
    const [eh, em] = String(session.end_time).split(":").map(Number);
    const [dy, dm, dd] = String(session.booked_date).split("-").map(Number);
    const start = new Date(dy, dm - 1, dd, sh, sm);
    const end = new Date(dy, dm - 1, dd, eh, em);
    if (start > end) end.setDate(end.getDate() + 1);
    if (nowMs >= start.getTime() && nowMs <= end.getTime()) return true;
    return canRejoinLesson(session, now);
  } catch {
    return canRejoinLesson(session, now);
  }
}

/**
 * Rejoin an in-progress lesson (same booking id) until the booked window ends.
 * Parity with web `sessionUtils.canRejoinLesson` + backend `validateDepartedPartyRejoin`.
 */
export function canRejoinLesson(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled" || status === "completed") return false;
  if (isLessonEffectivelyEnded(session, now)) return false;
  if (session?.actual_end_at) {
    const endedMs = new Date(session.actual_end_at).getTime();
    if (Number.isFinite(endedMs) && now.getTime() >= endedMs) return false;
  }
  const joined =
    !!session?.both_joined_at ||
    !!session?.first_joined_at ||
    String(session?.instant_phase ?? "").toUpperCase() === "ACTIVE" ||
    isInstantLessonLive(session, now);

  // Rejoin only after someone actually entered the lesson.
  if (!joined) return false;

  // Booked window ended → no rejoin (matches backend validateDepartedPartyRejoin).
  const bookedEnd = getSessionEnd(session);
  if (bookedEnd && now.getTime() > bookedEnd.getTime()) return false;

  return status === "confirmed" || status === "upcoming";
}

/**
 * True when the button should read "Rejoin Now" for the current user.
 * Uses the backend's per-user `has_joined`; falls back to the session-wide heuristic
 * when an older API omits it. Parity with web `shouldShowRejoin`.
 */
export function shouldShowRejoin(session: any, now = new Date()): boolean {
  if (!canEnterLesson(session, now)) return false;
  if (typeof session?.has_joined === "boolean") return session.has_joined;
  return !canJoinSession(session, now);
}

/** Whether the Join button should be enabled (web `meetingAvailability` parity). */
export function canJoinSession(session: any, now = new Date()): boolean {
  const status = normalizeSessionStatus(session?.status);
  if (status === "cancelled" || status === "completed") return false;
  if (isPendingBooking(session)) return false;
  if (!isSessionConfirmedForJoin(session)) return false;

  const nowMs = now.getTime();

  if (isInstantLesson(session)) {
    const joinDeadline = session?.join_deadline_at
      ? new Date(session.join_deadline_at).getTime()
      : NaN;
    if (Number.isFinite(joinDeadline)) {
      return nowMs <= joinDeadline;
    }
    const acceptedAt = session?.accepted_at
      ? new Date(session.accepted_at).getTime()
      : NaN;
    if (!Number.isFinite(acceptedAt)) return false;
    return nowMs - acceptedAt <= INSTANT_JOIN_AFTER_ACCEPT_MS;
  }

  const start = getSessionStart(session);
  const end = getSessionEnd(session);

  /** Legacy / instant-style rows without ISO slot times — match web (allow join when confirmed). */
  if (!session?.start_time && !session?.end_time && !session?.session_start_time) {
    return status === "confirmed" || status === "upcoming";
  }

  if (!start) return status === "confirmed" || status === "upcoming";

  const endMs = (end ?? start).getTime() + LATE_JOIN_MS;
  return nowMs >= start.getTime() - EARLY_JOIN_MS && nowMs <= endMs;
}

/** Join or rejoin — for session list / detail CTAs. */
export function canEnterLesson(session: any, now = new Date()): boolean {
  return canJoinSession(session, now) || canRejoinLesson(session, now);
}

/** User-facing reason Join is disabled (for hints under the button). */
export function getJoinDisabledReason(session: any, now = new Date()): string {
  const status = normalizeSessionStatus(session?.status);
  if (isPendingBooking(session)) {
    if (isInstantLesson(session)) {
      return "Join opens after your Expert accepts.";
    }
    return "Confirm this session first. Join is available after confirmation.";
  }
  if (status === "cancelled") return "This session was cancelled.";
  if (status === "completed") return "This session has already ended.";
  if (!isSessionConfirmedForJoin(session)) {
    return "This session is not ready to join yet.";
  }

  if (isInstantLesson(session)) {
    if (!session?.accepted_at && !session?.both_joined_at) {
      return "Instant lessons can be joined after the coach confirms.";
    }
    if (isInstantLessonLive(session)) {
      const endMs = getInstantLessonEndMs(session);
      if (endMs != null && now.getTime() > endMs) {
        return "This instant lesson has ended.";
      }
      if (!canRejoinLesson(session, now)) {
        return "This instant lesson is no longer available.";
      }
      return "";
    }
    if (!canJoinSession(session, now) && !canRejoinLesson(session, now)) {
      return "The join window for this instant lesson has expired.";
    }
  }

  const start = getSessionStart(session);
  if (!start) return "";

  const nowMs = now.getTime();
  const openMs = start.getTime() - EARLY_JOIN_MS;
  if (nowMs < openMs) {
    const openAt = new Date(openMs);
    return `Join opens at ${formatClock12(openAt)} (15 min before start).`;
  }

  const end = getSessionEnd(session);
  const endMs = (end ?? start).getTime() + LATE_JOIN_MS;
  if (nowMs > endMs) {
    return "The join window for this session has ended.";
  }

  return "";
}

export function getOtherParty(session: any, isTrainer: boolean) {
  return isTrainer ? session?.trainee_info : session?.trainer_info;
}

/** Extract booking id from socket notification payloads. */
export function extractBookingIdFromNotification(payload: {
  bookingInfo?: Record<string, unknown>;
}): string | undefined {
  const info = payload?.bookingInfo;
  if (!info) return undefined;
  const raw =
    info.bookingId ?? info.booking_id ?? info._id ?? info.id ?? info.sessionId;
  return raw != null ? String(raw) : undefined;
}

export function isNewBookingNotificationTitle(title?: string | null): boolean {
  const t = (title ?? "").toLowerCase();
  return t.includes("booking request") || t.includes("instant lesson request");
}

export type SessionStatusTab = "upcoming" | "confirmed" | "completed" | "cancelled";

export function dedupeSessionsById(sessions: any[]): any[] {
  const seen = new Set<string>();
  return sessions.filter((session) => {
    const id = String(session?._id ?? session?.id ?? "");
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * Client-side tab filter aligned with backend status values (`booked`, `confirmed`,
 * `completed`, `canceled`) and instant-lesson phases.
 */
export function filterSessionsForStatusTab(
  sessions: any[],
  tab: SessionStatusTab,
  now = new Date()
): any[] {
  const nowMs = now.getTime();

  return sessions.filter((session) => {
    const status = normalizeSessionStatus(session?.status);
    const phase = String(session?.instant_phase ?? "").toLowerCase();
    const isCancelledRow = status === "cancelled" || phase === "cancelled";

    if (tab === "cancelled") {
      return isCancelledRow;
    }

    // Defense in depth: never keep cancelled/declined rows on active tabs
    // even if a stale upcoming API response still includes them.
    if (isCancelledRow) return false;

    if (tab === "completed") {
      // Rejoinable rows wait on the active tabs. A row the server already marked completed
      // is in no other list, so it shows here at once.
      if (status !== "completed" && isEarlyEndedWithinBookedWindow(session, now)) return false;
      return (
        status === "completed" ||
        phase === "completed" ||
        isLessonEffectivelyEnded(session, now)
      );
    }

    if (isEarlyEndedWithinBookedWindow(session, now)) {
      // Rejoinable after an early end: shown with the active sessions (the screen no longer has a Confirmed tab).
      return tab === "confirmed" || tab === "upcoming";
    }

    if (isLessonEffectivelyEnded(session, now)) return false;

    if (status === "completed" || phase === "completed") {
      return false;
    }

    if (isInstantExpiredForLists(session, now)) return false;

    if (tab === "confirmed") {
      if (status === "confirmed" && !isLessonEffectivelyEnded(session, now)) return true;
      if (
        isInstantLesson(session) &&
        isSessionConfirmedForJoin(session) &&
        !isPendingBooking(session) &&
        !isLessonEffectivelyEnded(session, now)
      ) {
        return true;
      }
      return false;
    }

    // Upcoming: pending requests + active future sessions (scheduled or instant).
    if (isPendingBooking(session)) return true;
    if (status === "upcoming") return true;

    if (status === "confirmed") {
      if (isInstantLesson(session)) {
        return canEnterLesson(session, now) || canRejoinLesson(session, now);
      }
      const end = getSessionEnd(session);
      const start = getSessionStart(session);
      const anchor = end ?? start;
      if (!anchor) return true;
      return nowMs <= anchor.getTime() + LATE_JOIN_MS;
    }

    if (status === "booked" && !isInstantLesson(session)) return true;

    return false;
  });
}

/**
 * Params for opening the Meeting screen from any "Join / Rejoin" button.
 * Instant lessons skip the precall lobby (the other party is already waiting)
 * and run the server join-readiness check in MeetingRouter, so every entry
 * point behaves like the instant-lesson "Join now" modal.
 */
export function meetingParamsForSession(
  session: any,
  extra?: Record<string, unknown>
): { lessonId: string; skipLobby?: boolean } & Record<string, unknown> {
  const lessonId = String(session?._id ?? session?.id ?? "");
  return {
    lessonId,
    ...(isInstantLesson(session) ? { skipLobby: true } : {}),
    ...(extra ?? {}),
  };
}
