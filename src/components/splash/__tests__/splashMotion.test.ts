import { LOGO_FINGERTIP, LOGO_PIECES, LOGO_SOURCE, pieceCenter } from "../logoPieces";
import { SPLASH_MIN_DISPLAY_MS } from "../splashConstants";
import {
  buildSparkles,
  FLICK_MS,
  PROGRESS_FADE_MS,
  RIPPLE_COUNT,
  RIPPLE_MS,
  RIPPLE_STAGGER_MS,
  SPARKLE_CONE_DEG,
  SPARKLE_COUNT,
  SPARKLE_MS,
  STAR_BURST_MS,
  STAR_STAGGER_MS,
  STATUS_FADE_DURATION_MS,
  STATUS_FADE_MS,
  TAGLINE_START_MS,
  TAGLINE_WORD_MS,
  TAGLINE_WORD_STEP_MS,
  T_SNAP,
  WINDUP_START_MS,
} from "../splashMotion";

describe("splash snap timeline", () => {
  it("winds up before the snap and snaps early enough to feel immediate", () => {
    expect(WINDUP_START_MS).toBeLessThan(T_SNAP);
    expect(T_SNAP).toBeLessThanOrEqual(700);
    expect(T_SNAP + FLICK_MS).toBeLessThan(SPLASH_MIN_DISPLAY_MS);
  });

  it("launches the stars in order after the snap and finishes before the minimum display time", () => {
    expect(STAR_STAGGER_MS.red).toBeLessThan(STAR_STAGGER_MS.blue);
    expect(STAR_STAGGER_MS.blue).toBeLessThan(STAR_STAGGER_MS.green);
    expect(T_SNAP + STAR_STAGGER_MS.green + STAR_BURST_MS).toBeLessThan(SPLASH_MIN_DISPLAY_MS);
  });

  it("finishes ripples and sparkles before the minimum display time", () => {
    expect(T_SNAP + RIPPLE_STAGGER_MS * (RIPPLE_COUNT - 1) + RIPPLE_MS).toBeLessThan(SPLASH_MIN_DISPLAY_MS);
    expect(T_SNAP + 90 + SPARKLE_MS).toBeLessThan(SPLASH_MIN_DISPLAY_MS);
  });

  it("reveals the tagline, progress and status after the snap, all inside the minimum display time", () => {
    expect(TAGLINE_START_MS).toBeGreaterThan(T_SNAP);
    expect(PROGRESS_FADE_MS).toBeGreaterThan(TAGLINE_START_MS);
    expect(STATUS_FADE_MS).toBeGreaterThanOrEqual(PROGRESS_FADE_MS);
    // Five tagline words is the longest copy we ship; it must finish before the status text does.
    expect(TAGLINE_START_MS + 5 * TAGLINE_WORD_STEP_MS + TAGLINE_WORD_MS).toBeLessThanOrEqual(
      STATUS_FADE_MS + STATUS_FADE_DURATION_MS
    );
    expect(STATUS_FADE_MS + STATUS_FADE_DURATION_MS).toBeLessThan(SPLASH_MIN_DISPLAY_MS);
  });
});

describe("logo pieces", () => {
  it("keeps every layer inside the source artwork", () => {
    for (const p of Object.values(LOGO_PIECES)) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(LOGO_SOURCE.w);
      expect(p.y + p.h).toBeLessThanOrEqual(LOGO_SOURCE.h);
    }
  });

  it("launches the stars from the fingertips, which sit on the hand below them", () => {
    const hand = LOGO_PIECES.hand;
    expect(LOGO_FINGERTIP.x).toBeGreaterThanOrEqual(hand.x);
    expect(LOGO_FINGERTIP.x).toBeLessThanOrEqual(hand.x + hand.w);
    expect(LOGO_FINGERTIP.y).toBeGreaterThanOrEqual(hand.y);
    for (const name of ["red", "blue", "green"] as const) {
      expect(pieceCenter(name).y).toBeLessThan(LOGO_FINGERTIP.y);
    }
  });
});

describe("buildSparkles", () => {
  it("is deterministic across calls", () => {
    expect(buildSparkles()).toEqual(buildSparkles());
  });

  it("returns the requested number of sparkles", () => {
    expect(buildSparkles()).toHaveLength(SPARKLE_COUNT);
    expect(buildSparkles(4)).toHaveLength(4);
  });

  it("throws every sparkle upward inside the cone", () => {
    for (const s of buildSparkles()) {
      expect(s.dy).toBeLessThan(0);
      const angleFromUp = (Math.atan2(Math.abs(s.dx), -s.dy) * 180) / Math.PI;
      // Jitter can nudge the outermost sparkles slightly past the nominal cone.
      expect(angleFromUp).toBeLessThanOrEqual(SPARKLE_CONE_DEG + 8);
    }
  });

  it("staggers sparkles within a short window so the burst still reads as one beat", () => {
    for (const s of buildSparkles()) {
      expect(s.delay).toBeGreaterThanOrEqual(0);
      expect(s.delay).toBeLessThanOrEqual(90);
    }
  });
});
