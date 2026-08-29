/**
 * Phase 1 of composited lesson video on mobile: periodic stage snapshots via view-shot.
 * Frames are collected locally during recording; native MP4 mux is Phase 2.
 */

export const LESSON_STAGE_FRAME_SAMPLER_ENABLED = true;

/** Fallback interval when caller omits fps (≈15 fps). Prefer plan fps from resolveCaptureSize. */
export const LESSON_STAGE_FRAME_INTERVAL_MS = Math.round(1000 / 15);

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

  const tick = async () => {
    if (stopped || paused) return;
    const uri = await captureFrame();
    if (uri) frames.push(uri);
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
