/**
 * Clip seek/scrub sync helpers — shared by trainer emit, trainee debounce, and tests.
 */

export const CLIP_PLAYER_TIME_UPDATE_SEC = 0.1;
export const TRAINEE_SEEK_DEBOUNCE_MS = 100;
export const TRAINER_SCRUB_EMIT_MS = 80;

export type SeekHintLike = {
  progress: number;
  videoId?: string;
  receivedAt?: number;
  lockProgresses?: [number, number];
} | null;

/** Locked dual-clip scrub applies both panes immediately — no debounce. */
export function shouldDebounceTraineeSeek(hint: SeekHintLike): boolean {
  if (!hint) return false;
  if (hint.lockProgresses && hint.lockProgresses.length >= 2) return false;
  return true;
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
