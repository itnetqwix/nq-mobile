/**
 * Phase 1 of composited lesson video on mobile: periodic stage snapshots via view-shot.
 * Frames are collected locally during recording; native MP4 mux is Phase 2.
 */

export const LESSON_STAGE_FRAME_SAMPLER_ENABLED = true;

/** Fallback interval when caller omits fps (≈15 fps). Prefer plan fps from resolveCaptureSize. */
export const LESSON_STAGE_FRAME_INTERVAL_MS = Math.round(1000 / 15);

// ponytail: cap total frames so a 90-min lesson at 15fps doesn't exhaust
// temp storage. At 15fps: 90min × 60s × 15 = 81 000 frames — far too many.
// Cap at ~30min equivalent. Upgrade path: flush completed segments to native
// media file, reset frame buffer.
export const LESSON_STAGE_FRAME_MAX = 27_000;

export type LessonStageFrameSamplerHandle = {
  stop: () => Promise<string[]>;
  pause: () => void;
  resume: () => void;
  /** Ms between captured frames (for mux timing). */
  frameDurationMs: number;
};

export function startLessonStageFrameSampler(
  captureFrame: () => Promise<string | null>,
  intervalMs = LESSON_STAGE_FRAME_INTERVAL_MS
): LessonStageFrameSamplerHandle {
  const frames: string[] = [];
  let stopped = false;
  let paused = false;
  // ponytail: prevent overlapping view-shots; if a capture is already running
  // we simply skip the tick — ceiling: at high FPS this can reduce actual
  // frame count; upgrade path is a native continuous encoder.
  let capturing = false;

  const tick = async () => {
    if (stopped || paused || capturing) return;
    capturing = true;
    try {
      if (frames.length >= LESSON_STAGE_FRAME_MAX) {
        stopped = true;
        clearInterval(timer);
        return;
      }
      const uri = await captureFrame();
      if (uri && !stopped) frames.push(uri);
    } finally {
      capturing = false;
    }
  };

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);

  return {
    frameDurationMs: intervalMs,
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
    },
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      return [...frames];
    },
  };
}
