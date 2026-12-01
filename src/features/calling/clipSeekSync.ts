/**
 * Clip seek/scrub sync helpers — shared by trainer emit, trainee debounce, and tests.
 */

export const CLIP_PLAYER_TIME_UPDATE_SEC = 0.1;
/** Non-scrub remote seeks only — live scrub applies immediately. */
export const TRAINEE_SEEK_DEBOUNCE_MS = 100;
/** ~30fps scrub emits — trainee ClipPlayer seeks per event via clipScrubBus; faster floods its JS thread. */
export const TRAINER_SCRUB_EMIT_MS = 33;
/**
 * Scrub seek tolerance (seconds) while dragging.
 * expo-video: modest tolerance mid-scrub for throughput; commit uses 0 for accuracy.
 * Tighter than 0.25 so remote scrub frames land closer to the trainer thumb.
 */
export const SCRUB_SEEK_TOLERANCE_SEC = 0.12;
/**
 * Android ExoPlayer `seekTo` is async. Mid-drag seeks run one at a time, newest target wins:
 * the next seek starts when the player reports the previous target frame, but never sooner than
 * this gap after the previous one started (web `SCRUB_SEEK_MIN_GAP_MS` parity, tuned for local files).
 */
export const ANDROID_SCRUB_CHASE_MS = 50;
/** Fallback when the player never reports the target (stalled remote seek): free the slot after this. */
export const ANDROID_SCRUB_CHASE_MAX_WAIT_MS = 150;
/** A seek counts as landed when currentTime is within this many seconds of the target. */
export const ANDROID_SCRUB_CHASE_LAND_SEC = 0.2;

/**
 * Coalesce Android chase target: newer mid-scrub ms always replaces pending.
 * Pure helper for tests / docs — ClipPlayer writes through one ref the same way.
 */
export function nextAndroidChaseTarget(
  _pendingMs: number | null,
  nextMs: number
): number {
  return nextMs;
}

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
  // Locked dual: each pane must always take its own lock snap when present.
  if (lockMode && Array.isArray(lockProgresses)) {
    const paneSec = lockProgresses[paneIndex];
    if (typeof paneSec === "number" && Number.isFinite(paneSec)) {
      return Math.floor(paneSec * 1000);
    }
  }
  if (lockMode) {
    // Shared timeline without snaps — both panes chase the same progress.
    return Math.floor(progress * 1000);
  }
  if (!videoId || videoId === clipId) {
    return Math.floor(progress * 1000);
  }
  return null;
}

/**
 * Web `clip-mode.jsx` locked dual scrub:
 * longer clip → absolute `newProgress`; shorter → current + delta, clamped.
 * Optional `current` preserves relative offset between unequal-length clips.
 */
export function resolveLockedSeekProgresses(
  newProgress: number,
  durations: [number, number],
  current: [number, number] = [0, 0]
): [number, number] {
  const d0 = Math.max(0, Number(durations[0]) || 0);
  const d1 = Math.max(0, Number(durations[1]) || 0);
  const c0 = Math.max(0, Number(current[0]) || 0);
  const c1 = Math.max(0, Number(current[1]) || 0);
  const target = Math.max(0, Number(newProgress) || 0);

  if (d0 <= 0 && d1 <= 0) {
    return [target, target];
  }
  if (d0 <= 0) {
    return [target, Math.min(target, d1)];
  }
  if (d1 <= 0) {
    return [Math.min(target, d0), target];
  }

  const video0Longer = d0 >= d1;
  const longerCur = video0Longer ? c0 : c1;
  const shorterCur = video0Longer ? c1 : c0;
  const longerDur = video0Longer ? d0 : d1;
  const shorterDur = video0Longer ? d1 : d0;

  const longerNext = Math.min(target, longerDur);
  const delta = longerNext - longerCur;
  const shorterNext = Math.min(Math.max(shorterCur + delta, 0), shorterDur);

  return video0Longer ? [longerNext, shorterNext] : [shorterNext, longerNext];
}

/** Snapshot both pane times when entering lock — preserve independent scrub offsets. */
export function resolveLockEnterProgresses(
  current: [number, number]
): [number, number] {
  return [
    Math.max(0, Number(current[0]) || 0),
    Math.max(0, Number(current[1]) || 0),
  ];
}

/** Slider / heartbeat value while locked — always the longer clip's time (web range value). */
export function resolveLockedTimelineProgress(
  progresses: [number, number],
  durations: [number, number]
): number {
  const d0 = Math.max(0, Number(durations[0]) || 0);
  const d1 = Math.max(0, Number(durations[1]) || 0);
  if (d0 >= d1) return Math.max(0, Number(progresses[0]) || 0);
  return Math.max(0, Number(progresses[1]) || 0);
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
  // Unknown local → trust trainer heartbeat (trainee free-run bug if we drop).
  if (typeof localProgress !== "number") return true;
  return Math.abs(remoteProgress - localProgress) > driftResyncSec;
}

export function shouldApplyTraineeRemoteSeek(args: {
  isScrubbing: boolean;
  playingHeartbeat: boolean;
  remoteProgress: number;
  localProgress: number | undefined;
  driftResyncSec: number;
}): boolean {
  if (
    shouldApplyTraineeSeekOnTimeEvent({
      isScrubbing: args.isScrubbing,
      playingHeartbeat: args.playingHeartbeat,
    })
  ) {
    return true;
  }
  if (!args.playingHeartbeat) return true;
  return shouldResyncClipOnDrift(
    args.remoteProgress,
    args.localProgress,
    args.driftResyncSec
  );
}

export function buildLockedSeekSocketPayload(args: {
  videoId?: string;
  progress: number;
  lockProgresses: [number, number];
  scrubbing: boolean;
  /** Explicit play state for a scrub commit (e.g. `false` = stop on this frame). */
  playing?: boolean;
  sessionId?: string;
  userInfo: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    videoId: args.videoId,
    progress: args.progress,
    lockProgresses: args.lockProgresses,
    both: true,
    scrubbing: args.scrubbing,
    ...(typeof args.playing === "boolean" ? { playing: args.playing } : {}),
    userInfo: args.userInfo,
    sessionId: args.sessionId,
  };
}

/**
 * Trainee reconciliation from trainer heartbeats / paused beacons (`playing` flag on ON_VIDEO_TIME).
 * Returns the play state to apply, or null to leave things alone. A single lost or ignored
 * PLAY / PAUSE otherwise leaves the trainee wrong until the next press.
 */
export function shouldHealPlayState(args: {
  /** Trainer is mid-drag (payload `scrubbing`) or the local player is scrubbing. */
  scrubbing: boolean;
  remotePlaying: boolean | undefined;
  localPlaying: boolean;
  /** Local clip already reached its end — never restart it from a heartbeat. */
  localClipEnded: boolean;
}): boolean | null {
  if (args.scrubbing) return null;
  if (typeof args.remotePlaying !== "boolean") return null;
  if (args.remotePlaying === args.localPlaying) return null;
  if (args.remotePlaying && args.localClipEnded) return null;
  return args.remotePlaying;
}

/** Paused-state beacon cadence: slower than the playing heartbeat, never below 2.5s. */
export function pausedBeaconIntervalMs(heartbeatMs: number): number {
  return Math.max(2500, heartbeatMs * 3);
}
