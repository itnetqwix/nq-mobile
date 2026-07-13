/**
 * Clip seek/scrub sync helpers — shared by trainer emit, trainee debounce, and tests.
 */

export const CLIP_PLAYER_TIME_UPDATE_SEC = 0.1;
/** Non-scrub remote seeks only — live scrub applies immediately. */
export const TRAINEE_SEEK_DEBOUNCE_MS = 100;
/** ~60fps scrub emits so trainee frames track the trainer thumb (web range onChange). */
export const TRAINER_SCRUB_EMIT_MS = 16;
/**
 * Scrub seek tolerance (seconds). Exact 0 forces expensive seeks that starve the
 * Android main-queue / never paint mid-drag. ~1 frame @ 30fps keeps thumb tracking
 * without snapping back to a distant keyframe (the old large-tolerance bug).
 */
export const SCRUB_SEEK_TOLERANCE_SEC = 1 / 30;
/**
 * Android ExoPlayer `seekTo` is async on the main queue. Flooding it at 60Hz cancels
 * in-flight seeks before a frame paints. Chase like iOS VideoPlayerSeeker (~20fps).
 */
export const ANDROID_SCRUB_CHASE_MS = 48;

/** Skip re-applying the same scrub target (seconds). */
export function shouldApplyScrubSeekSec(
  nextSec: number,
  lastAppliedSec: number | null,
  epsilonSec = 0.001
): boolean {
  if (!Number.isFinite(nextSec)) return false;
  if (lastAppliedSec == null) return true;
  return Math.abs(lastAppliedSec - nextSec) >= epsilonSec;
}

/**
 * Whether to queue an Android chase seek instead of applying immediately.
 * Force commits always apply now; live scrub chases the latest thumb target.
 */
export function shouldQueueAndroidScrubChase(opts: {
  platform: string;
  scrubbing: boolean;
  force?: boolean;
}): boolean {
  return opts.platform === "android" && opts.scrubbing && !opts.force;
}

export type SeekHintLike = {
  progress: number;
  videoId?: string;
  receivedAt?: number;
  lockProgresses?: [number, number];
  /** Live drag — skip debounce + enable player scrubbing mode. */
  scrubbing?: boolean;
} | null;

/** Locked dual-clip / live scrub / commit apply immediately — emit side already throttles. */
export function shouldDebounceTraineeSeek(hint: SeekHintLike): boolean {
  if (!hint) return false;
  // ponytail: debounce used to batch scrub floods; trainer emit is now ~33ms + scrubbing flag.
  // Returning true here only delayed the final commit seek and made trainee frames lag.
  return false;
}

export function computeSeekTargetMsForPane(
  hint: SeekHintLike,
  paneIndex: 0 | 1,
  clipId: string | null,
  lockMode: boolean
): number | null {
  if (!hint || !Number.isFinite(hint.progress)) return null;
  const { progress, videoId, lockProgresses } = hint;
  if (lockMode && lockProgresses) {
    return Math.floor(lockProgresses[paneIndex] * 1000);
  }
  if (!videoId || videoId === clipId || (lockMode && !videoId)) {
    return Math.floor(progress * 1000);
  }
  if (videoId === clipId) {
    return Math.floor(progress * 1000);
  }
  return null;
}

export function resolveLockedSeekProgresses(
  sec: number,
  durations: [number, number]
): [number, number] {
  const clamped = Math.max(0, sec);
  const p0 = durations[0] > 0 ? Math.min(clamped, durations[0]) : clamped;
  const p1 = durations[1] > 0 ? Math.min(clamped, durations[1]) : clamped;
  return [p0, p1];
}

export function shouldEmitTrainerScrub(now: number, lastEmitMs: number): boolean {
  return now - lastEmitMs >= TRAINER_SCRUB_EMIT_MS;
}

/** Trainee: scrub / pause seeks apply immediately; playback heartbeats may drift-correct. */
export function shouldApplyTraineeSeekOnTimeEvent(args: {
  isScrubbing: boolean;
  playingHeartbeat: boolean;
}): boolean {
  return args.isScrubbing || !args.playingHeartbeat;
}

export function shouldResyncClipOnDrift(
  remoteProgress: number,
  localProgress: number | undefined,
  driftResyncSec: number
): boolean {
  if (typeof localProgress !== "number") return false;
  return Math.abs(remoteProgress - localProgress) > driftResyncSec;
}

export function buildLockedSeekSocketPayload(args: {
  videoId?: string;
  progress: number;
  lockProgresses: [number, number];
  scrubbing: boolean;
  sessionId: string;
  userInfo: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    videoId: args.videoId,
    progress: args.progress,
    lockProgresses: args.lockProgresses,
    both: true,
    scrubbing: args.scrubbing,
    userInfo: args.userInfo,
    sessionId: args.sessionId,
  };
}
