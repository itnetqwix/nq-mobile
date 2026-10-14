/**
 * Cold-start splash timeline. The native launch screen shows the logo's hand + NETQWIX wordmark (no stars);
 * the JS splash starts from those exact pixels, so there is no flash at the hand-off. Everything is keyed to
 * `T_SNAP` (the instant the fingers snap) so the flick, haptic, ripples, sparkles and stars stay locked
 * together. All values are milliseconds from the moment the logo has painted.
 */

/** Hand tenses (anticipation) right before the snap. */
export const WINDUP_START_MS = 120;

/** The snap: hand flick, haptic, flash, ripples, sparkles and stars all land here. */
export const T_SNAP = 560;

/** How long the flick takes before the hand springs back to rest. */
export const FLICK_MS = 80;

/** Stars (red, blue, green) leave the fingertips one after another and fly home along an arc. */
export const STAR_STAGGER_MS = { red: 0, blue: 70, green: 130 } as const;
export const STAR_BURST_MS = 700;

/** Soft glow at the fingertips on the snap. */
export const FLASH_MS = 520;

/** Shock ripples travelling out from the fingertips through the backdrop. */
export const RIPPLE_MS = 950;
export const RIPPLE_STAGGER_MS = 130;
export const RIPPLE_COUNT = 2;

/** Sparkle particles thrown off by the snap. */
export const SPARKLE_COUNT = 9;
export const SPARKLE_MS = 760;

/** Content that follows the snap. */
export const TAGLINE_START_MS = T_SNAP + 260;
export const TAGLINE_WORD_STEP_MS = 70;
export const TAGLINE_WORD_MS = 380;
export const PROGRESS_FADE_MS = T_SNAP + 640;
export const STATUS_FADE_MS = T_SNAP + 720;
export const STATUS_FADE_DURATION_MS = 360;

/**
 * Splash → app hand-off, in order:
 *  1. calm      – splash freezes its looping motion (the next step is the heavy one),
 *  2. handoff   – the app mounts underneath the *still* splash (any frame hitches happen while nothing moves),
 *  3. idle      – wait until the JS thread is smooth again,
 *  4. reveal    – iris opens on the finished Locker.
 */
export const CALM_MS = 140;
/** JS frames in a row that must come in under `IDLE_FRAME_MS` before we reveal. */
export const IDLE_STABLE_FRAMES = 6;
export const IDLE_FRAME_MS = 26;
/** Never hold the splash longer than this waiting for the navigator/idle; reveal whatever is there. */
export const HANDOFF_MAX_WAIT_MS = 1800;
/** Extra beat after the navigator reports ready, so the first screen's layout and paint land before the reveal. */
export const HANDOFF_SETTLE_MS = 80;

/** Reveal: content lifts away, then the iris opens from the logo. Total = `REVEAL_MS`. */
export const CONTENT_EXIT_MS = 240;
export const IRIS_DELAY_MS = 40;
export const IRIS_MS = 760;
export const REVEAL_MS = IRIS_DELAY_MS + IRIS_MS;
/** Reduce-Motion dissolve: a plain, quick fade. */
export const REVEAL_REDUCED_MS = 180;

/** Half-angle of the upward cone the sparkles fan out into, in degrees. */
export const SPARKLE_CONE_DEG = 80;

export type SparkleSpec = {
  /** Final offset from the fingertips, in px (negative `dy` = up). */
  dx: number;
  dy: number;
  size: number;
  /** Total spin over the flight, in degrees. */
  spin: number;
  /** Stagger after `T_SNAP`, in ms. */
  delay: number;
  /** Index into the sparkle palette. */
  tone: number;
};

/** Cheap deterministic 0..1 hash so the burst looks organic but is identical on every launch (and testable). */
function hash01(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Sparkles fanned evenly across an upward cone, with deterministic jitter in angle, reach, size and timing. */
export function buildSparkles(count: number = SPARKLE_COUNT): SparkleSpec[] {
  const out: SparkleSpec[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const jitter = (hash01(i + 1) - 0.5) * (SPARKLE_CONE_DEG / count) * 1.4;
    const angle = ((t - 0.5) * 2 * SPARKLE_CONE_DEG + jitter) * (Math.PI / 180);
    const reach = 46 + hash01(i + 40) * 70;
    out.push({
      dx: Math.sin(angle) * reach,
      dy: -Math.cos(angle) * reach,
      size: 7 + Math.round(hash01(i + 80) * 8),
      spin: (hash01(i + 120) - 0.5) * 160,
      delay: Math.round(hash01(i + 160) * 90),
      tone: i % 4,
    });
  }
  return out;
}
