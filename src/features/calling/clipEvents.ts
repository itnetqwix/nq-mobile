/**
 * Clip / drawing socket events used during a lesson. Wire names match
 * `nq-frontend-main/helpers/events.ts` so trainer (web) ↔ trainee (mobile) and
 * any future mobile ↔ mobile combinations all stay in sync.
 */
export const CLIP_EVENTS = {
  /** Trainer selects which clip is "on the big screen" or swaps layout. */
  ON_VIDEO_SELECT: "ON_VIDEO_SELECT",
  ON_VIDEO_SHOW: "ON_VIDEO_SHOW",
  ON_VIDEO_HIDE: "ON_VIDEO_HIDE",
  ON_VIDEO_PLAY_PAUSE: "ON_VIDEO_PLAY_PAUSE",
  ON_VIDEO_TIME: "ON_VIDEO_TIME",
  TOGGLE_DRAWING_MODE: "TOGGLE_DRAWING_MODE",
  TOGGLE_FULL_SCREEN: "TOGGLE_FULL_SCREEN",
  TOGGLE_LOCK_MODE: "TOGGLE_LOCK_MODE",
  ON_CLEAR_CANVAS: "ON_CLEAR_CANVAS",
  ON_VIDEO_ZOOM_PAN: "ON_VIDEO_ZOOM_PAN",
  /** Per-clip playback speed (trainer → trainee). */
  ON_VIDEO_PLAYBACK_RATE: "ON_VIDEO_PLAYBACK_RATE",
  /** Trainer-driven PIP positions/sizes (mobile ↔ web). */
  MEETING_TILE_LAYOUT: "MEETING_TILE_LAYOUT",
  /** Peer status while trainer captures / titles a game-plan shot. */
  MEETING_SCREENSHOT_STATE: "MEETING_SCREENSHOT_STATE",
  /** Web trainee → coach: clip paused until a tap. Native coach ignores it (no chip yet). */
  MEETING_CLIP_TAP_NEEDED: "MEETING_CLIP_TAP_NEEDED",
  /** Booking trainee_clip list changed mid-lesson. */
  SESSION_CLIPS_UPDATED: "SESSION_CLIPS_UPDATED",
} as const;

export type ClipUserInfo = {
  from_user: string;
  to_user: string;
};

/** Web historically used lockMode/isLocked; mobile used locked/isLockMode. */
export function readLockMode(
  payload: Record<string, unknown> | null | undefined,
  fallback = false
): boolean {
  if (!payload) return fallback;
  if (typeof payload.lockMode === "boolean") return payload.lockMode;
  if (typeof payload.isLocked === "boolean") return payload.isLocked;
  if (typeof payload.locked === "boolean") return payload.locked;
  if (typeof payload.isLockMode === "boolean") return payload.isLockMode;
  return fallback;
}

export function buildLockModeFields(locked: boolean) {
  return {
    lockMode: locked,
    isLocked: locked,
    locked,
    isLockMode: locked,
  };
}

/** Normalized fullscreen payload — web uses `isMaximized`, mobile uses both. */
export function buildFullscreenPayload(args: {
  on: boolean;
  userInfo: ClipUserInfo;
  sessionId?: string;
  clipIndex?: 0 | 1 | null;
  layoutMode?: "clipFullscreen" | "stacked" | "default";
}) {
  const { on, userInfo, sessionId, clipIndex, layoutMode } = args;
  return {
    userInfo,
    sessionId,
    isFullscreen: on,
    isMaximized: on,
    ...(clipIndex === 0 || clipIndex === 1 ? { clipIndex } : {}),
    ...(layoutMode ? { layoutMode } : {}),
  };
}

/** Ignore socket echoes from the local trainer and foreign sessions. */
export function shouldApplyRemoteSocketEvent(
  payload: { sessionId?: string; userInfo?: ClipUserInfo } | null | undefined,
  opts: { sessionId?: string; myUserId: string; isTrainer: boolean }
): boolean {
  if (!payload) return false;
  if (
    opts.sessionId &&
    payload.sessionId != null &&
    String(payload.sessionId) !== String(opts.sessionId)
  ) {
    return false;
  }
  const from = String(payload.userInfo?.from_user ?? "");
  if (opts.isTrainer && from && from === String(opts.myUserId)) return false;
  return true;
}

/** Payload that travels over `ON_VIDEO_SELECT`. */
export type ClipSelectPayload = {
  type: "swap" | "clip" | string;
  id: string | null;
  userInfo: ClipUserInfo;
};

/** Payload that travels over `ON_VIDEO_PLAY_PAUSE`. */
export type ClipPlayPausePayload = {
  videoId: string;
  isPlaying: boolean;
  both?: boolean;
  userInfo: ClipUserInfo;
};

/** Payload that travels over `ON_VIDEO_TIME`. */
export type ClipSeekPayload = {
  videoId: string;
  progress: number;
  both?: boolean;
  userInfo: ClipUserInfo;
};
