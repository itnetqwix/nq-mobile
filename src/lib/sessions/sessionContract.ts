/**
 * Cross-platform session contract — event names and phases aligned with
 * nq-backend `config/constance.ts` and nq-frontend `helpers/events.ts`.
 *
 * Mobile and web MUST use the same wire strings so MongoDB + socket rooms
 * stay the single source of truth for in-call state.
 */

/** Booking list sync (server → client). Instant accept uses PHASE, not STATUS_UPDATED. */
export const BOOKING_SOCKET_EVENTS = {
  CREATED: "BOOKING_CREATED",
  STATUS_UPDATED: "BOOKING_STATUS_UPDATED",
} as const;

/** Instant lesson lifecycle (client ↔ server). */
export const INSTANT_LESSON_SOCKET_EVENTS = {
  REQUEST: "INSTANT_LESSON_REQUEST",
  ACCEPT: "INSTANT_LESSON_ACCEPT",
  DECLINE: "INSTANT_LESSON_DECLINE",
  EXPIRE: "INSTANT_LESSON_EXPIRE",
  PHASE: "INSTANT_LESSON_PHASE",
  TRAINEE_CANCELLED: "INSTANT_LESSON_TRAINEE_CANCELLED",
  CLIPS_SELECTED: "INSTANT_LESSON_CLIPS_SELECTED",
  SESSION_RECORDING: "INSTANT_LESSON_SESSION_RECORDING",
  SCREEN_CAPTURE_DETECTED: "SCREEN_CAPTURE_DETECTED",
} as const;

/** In-call room + timer (session:{bookingId} on server). */
export const LESSON_SOCKET_EVENTS = {
  STATE_SYNC: "LESSON_STATE_SYNC",
  STATE_REQUEST: "LESSON_STATE_REQUEST",
  SET_FOCUSED_CLIP: "LESSON_SET_FOCUSED_CLIP",
  LIVE_NOTE_ADD: "LESSON_LIVE_NOTE_ADD",
  /** WebRTC call/network quality broadcast (live) — not clip ABR. */
  QUALITY_UPDATE: "LESSON_QUALITY_UPDATE",
  /**
   * Phase 2 reserved — clip ABR / bitrate ladder updates.
   * Do not emit or handle while LESSON_CLIP_DELIVERY.HLS_ABR_DEFERRED.
   */
  CLIP_ABR_UPDATE: "LESSON_CLIP_ABR_UPDATE",
  TIMER_STARTED: "TIMER_STARTED",
  TIME_PAUSED: "LESSON_TIME_PAUSED",
  TIME_RESUMED: "LESSON_TIME_RESUMED",
  TIME_ENDED: "LESSON_TIME_ENDED",
  TIMER_EXTENDED: "LESSON_TIMER_EXTENDED",
  TIMER_ERROR: "LESSON_TIMER_ERROR",
  TIMER_START_REQUEST: "LESSON_TIMER_START_REQUEST",
  TIMER_PAUSE_REQUEST: "LESSON_TIMER_PAUSE_REQUEST",
  TIMER_RESUME_REQUEST: "LESSON_TIMER_RESUME_REQUEST",
  END_EARLY_REQUEST: "LESSON_END_EARLY_REQUEST",
  VIDEO_LOADING: "LESSON_VIDEO_LOADING",
  VIDEO_BUFFERING: "LESSON_VIDEO_BUFFERING",
  VIDEO_READY: "LESSON_VIDEO_READY",
  SESSION_PHASE: "LESSON_SESSION_PHASE",
} as const;

/** Backend-authoritative readiness phase (also on LESSON_STATE_SYNC.sessionPhase). */
export const LESSON_SESSION_PHASE = {
  WAITING_FOR_USERS: "waiting_for_users",
  BUFFERING_VIDEO: "buffering_video",
  BOTH_READY: "both_ready",
  COUNTDOWN: "countdown",
  LIVE: "live",
  ENDED: "ended",
} as const;

export type LessonSessionPhase =
  (typeof LESSON_SESSION_PHASE)[keyof typeof LESSON_SESSION_PHASE];

export const LESSON_READY_COUNTDOWN_SECONDS = 10;

/**
 * Live-lesson clip delivery — keep in sync with netqwix_frontend_v2 + nq-backend.
 *
 * Phase 1 (current): progressive MP4 + VIDEO_LOADING / BUFFERING / READY,
 * then BOTH_READY → 10s COUNTDOWN → LIVE (timer). Playback authority stays
 * with the trainer; clients lock play/scrub/annotate until LIVE.
 *
 * Phase 2 (deferred on purpose): HLS / ABR adaptive streaming. Do not wire
 * m3u8 ladders or CLIP_ABR_UPDATE until product unblocks.
 * Call QUALITY_UPDATE stays live for WebRTC network quality only.
 */
export const LESSON_CLIP_DELIVERY = {
  PHASE: 1,
  MODE: "progressive_mp4",
  HLS_ABR_DEFERRED: true,
} as const;

/** HLS / DASH (and similar) — blocked while Phase 2 is deferred. */
export function isAdaptiveStreamingUrl(url: string): boolean {
  const u = String(url || "").trim();
  if (!u) return false;
  return (
    /\.m3u8(\?|$)/i.test(u) ||
    /\.mpd(\?|$)/i.test(u) ||
    /\/(hls|dash)\//i.test(u)
  );
}

/**
 * Phase 1 gate: return progressive URLs only.
 * Adaptive (m3u8/mpd) → null while HLS_ABR_DEFERRED.
 */
export function phase1ClipPlaybackUrl(
  url: string | null | undefined
): string | null {
  const u = String(url || "").trim();
  if (!u) return null;
  if (LESSON_CLIP_DELIVERY.HLS_ABR_DEFERRED && isAdaptiveStreamingUrl(u)) {
    return null;
  }
  return u;
}

/** Asymmetric end-call — partner chooses whether to end the booking. */
export const SESSION_DEPARTURE_SOCKET_EVENTS = {
  PROMPT: "SESSION_DEPARTURE_PROMPT",
  RESOLVED: "SESSION_DEPARTURE_RESOLVED",
  STAYED: "SESSION_DEPARTURE_STAYED",
} as const;

export const GAME_PLAN_SOCKET_EVENTS = {
  SHARED: "GAME_PLAN_SHARED",
  PDF_READY: "SESSION_GAME_PLAN_PDF_READY",
} as const;

export const SESSION_RECORDING_SOCKET_EVENTS = {
  READY: "SESSION_RECORDING_READY",
  UPDATED: "SESSION_RECORDING_UPDATED",
  /** LiveKit server recording died or produced no file. */
  FAILED: "LESSON_RECORDING_FAILED",
  /** LiveKit server recording confirmed live — drives the top-bar REC chip. */
  STARTED: "LESSON_RECORDING_STARTED",
} as const;

export const PARTICIPANT_SOCKET_EVENTS = {
  STATUS_CHANGED: "PARTICIPANT_STATUS_CHANGED",
  LEFT: "PARTICIPANT_LEFT",
  STALE: "PARTICIPANT_STALE",
} as const;

/** Mongo `instant_phase` values (backend `config/instantLesson.ts`). */
export const INSTANT_PHASE = {
  PENDING_ACCEPT: "pending_accept",
  PENDING_JOIN: "pending_join",
  ACTIVE: "active",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
} as const;

/**
 * Layers of truth (read in order for debugging handoffs):
 * 1. MongoDB booking row — status, deadlines, refund, both_joined_at
 * 2. Socket session room `session:{bookingId}` — timer, presence, clips, layout
 * 3. MemCache P2P routing — one socket per user; room events reach all tabs in call
 * 4. Local UI state — instant overlays; rebuilt via reconcile on connect/foreground
 */
