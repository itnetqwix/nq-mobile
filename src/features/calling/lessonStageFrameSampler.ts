/**
 * Phase 1 of composited lesson video on mobile: periodic stage snapshots via view-shot.
 * Frames are collected locally during recording; native MP4 mux is Phase 2.
 *
 * Memory: keep the in-memory URI list small. Flush completed segments to a native
 * MP4 via `onSegment` so a long lesson cannot accumulate tens of thousands of JPEGs
 * (jetsam / LMK). Ceiling: segment videos are concatenated at finalize only if
 * multiple segments exist — see muxLessonRecordingUpload.
 */

export const LESSON_STAGE_FRAME_SAMPLER_ENABLED = true;

/** Fallback interval when caller omits fps (≈10 fps — safer than 15 under WebRTC). */
export const LESSON_STAGE_FRAME_INTERVAL_MS = Math.round(1000 / 10);

/** Hard cap on view-shot fps (plan may ask for 15/24/30; those heat + OOM devices). */
export const LESSON_STAGE_FRAME_FPS_CAP = 10;

/**
 * Flush to native compose every N frames (~4s at 10fps).
 * Native composers must decode one frame at a time — keep batches small for jetsam.
 * Upgrade path: continuous native encoder (no JPEG ring).
 */
export const LESSON_STAGE_FRAME_SEGMENT = 40;

/**
 * Absolute stop — ~7.5 min at 10fps across segments.
 * Longer lessons keep audio; video stops sampling (ponytail ceiling).
 */
export const LESSON_STAGE_FRAME_MAX = 4_500;

export type LessonStageFrameSamplerHandle = {
  stop: () => Promise<string[]>;
  pause: () => void;
  resume: () => void;
  /**
   * Measured ms between retained frames (for mux timing). view-shot rarely hits
   * the requested interval, so a fixed value plays the take too fast/slow vs audio.
   */
  readonly frameDurationMs: number;
  /**
   * Actual capture time of each retained frame, pause-adjusted and normalized so
   * the first frame is 0 — parallel array to the `frames` returned by `stop()`.
   * Lets the native composer place each frame at when it was really captured
   * instead of a flat average, which drifts against audio when capture isn't steady.
   */
  readonly frameTimestampsMs: number[];
};

export function startLessonStageFrameSampler(
  captureFrame: () => Promise<string | null>,
  intervalMs = LESSON_STAGE_FRAME_INTERVAL_MS,
  opts?: {
    maxFrames?: number;
    segmentSize?: number;
    /** Called with a full segment of frame URIs; should compose + free JPEGs. */
    onSegment?: (frameUris: string[]) => Promise<void>;
  }
): LessonStageFrameSamplerHandle {
  const frames: string[] = [];
  /** Pause-adjusted capture clock per retained frame (parallel to `frames`). */
  const frameTimes: number[] = [];
  let pausedAt: number | null = null;
  let pausedTotalMs = 0;
  const maxFrames = opts?.maxFrames ?? LESSON_STAGE_FRAME_MAX;
  const segmentSize = opts?.segmentSize ?? LESSON_STAGE_FRAME_SEGMENT;
  let totalCaptured = 0;
  let stopped = false;
  let paused = false;
  // ponytail: prevent overlapping view-shots; if a capture is already running
  // we simply skip the tick — ceiling: at high FPS this can reduce actual
  // frame count; upgrade path is a native continuous encoder.
  let capturing = false;
  let flushing = false;
  // A live WebRTC video view often screenshots as blank, so every capture is
  // rejected. After a run of empties, probe once a second instead of 10x/s: the
  // storm of failed view-shots costs CPU/memory mid-call, and we still recover
  // as soon as a real frame comes back.
  const BLANK_STREAK_BACKOFF = 30;
  const BLANK_BACKOFF_EVERY = 10;
  let blankStreak = 0;
  let backoffTick = 0;

  const flushSegmentIfNeeded = async (force = false) => {
    if (flushing || !opts?.onSegment) return;
    if (!force && frames.length < segmentSize) return;
    if (frames.length < 2) return;
    flushing = true;
    const batch = frames.splice(0, frames.length);
    const batchTimes = frameTimes.splice(0, frameTimes.length);
    try {
      await opts.onSegment(batch);
    } catch (e) {
      // Put frames back so finalize can still try a last mux.
      frames.unshift(...batch);
      frameTimes.unshift(...batchTimes);
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.warn("[recording] segment flush failed", e);
      }
    } finally {
      flushing = false;
    }
  };

  const tick = async () => {
    if (stopped || paused || capturing) return;
    if (blankStreak >= BLANK_STREAK_BACKOFF) {
      backoffTick = (backoffTick + 1) % BLANK_BACKOFF_EVERY;
      if (backoffTick !== 0) return;
    }
    capturing = true;
    try {
      if (totalCaptured >= maxFrames) {
        stopped = true;
        clearInterval(timer);
        // eslint-disable-next-line no-console
        console.warn("[recording] frame sampler hit maxFrames", maxFrames);
        return;
      }
      let uri: string | null = null;
      try {
        uri = await captureFrame();
      } catch {
        uri = null;
      }
      if (!uri) {
        blankStreak += 1;
        if (blankStreak === BLANK_STREAK_BACKOFF) {
          // eslint-disable-next-line no-console
          console.warn("[recording] frame sampler: captures keep coming back blank — backing off");
        }
      } else {
        blankStreak = 0;
      }
      if (uri && !stopped) {
        frames.push(uri);
        frameTimes.push(Date.now() - pausedTotalMs);
        totalCaptured += 1;
        if (totalCaptured === 1 || totalCaptured % 50 === 0) {
          // eslint-disable-next-line no-console
          console.warn("[recording] frames", totalCaptured);
        }
        // Don't hold `capturing` while a segment encodes — that froze the stage for seconds.
        void flushSegmentIfNeeded(false);
      }
    } finally {
      capturing = false;
    }
  };

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);

  return {
    get frameDurationMs() {
      if (frameTimes.length < 2) return intervalMs;
      const span = frameTimes[frameTimes.length - 1]! - frameTimes[0]!;
      return Math.max(1, Math.round(span / (frameTimes.length - 1)));
    },
    get frameTimestampsMs() {
      const origin = frameTimes[0] ?? 0;
      return frameTimes.map((t) => t - origin);
    },
    pause: () => {
      if (paused) return;
      paused = true;
      pausedAt = Date.now();
    },
    resume: () => {
      if (!paused) return;
      paused = false;
      if (pausedAt != null) pausedTotalMs += Date.now() - pausedAt;
      pausedAt = null;
    },
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      // Wait for in-flight capture/flush briefly.
      for (let i = 0; i < 40 && (capturing || flushing); i += 1) {
        await new Promise((r) => setTimeout(r, 25));
      }
      return [...frames];
    },
  };
}
