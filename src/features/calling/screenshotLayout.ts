/** Which clip panes to capture for the current on-screen layout. */
export function resolveScreenshotClipPanes(args: {
  clipCount: number;
  clipFocusIndex: 0 | 1 | null | undefined;
}): Array<0 | 1> {
  const focus = args.clipFocusIndex;
  if ((focus === 0 || focus === 1) && focus < args.clipCount) {
    return [focus];
  }
  if (args.clipCount >= 2) return [0, 1];
  return [0];
}

/**
 * When a live camera fills the stage (live-focus over clips), screenshots must
 * grab the webcam stream — not the clip panes still mounted underneath.
 * Mirrors web `stagePrefersLiveCapture`.
 */
export function prefersLiveScreenshotCapture(args: {
  hasClipStage: boolean;
  inLiveFocus: boolean;
  clipPaneCount: number;
}): boolean {
  if (args.inLiveFocus) return true;
  if (!args.hasClipStage || args.clipPaneCount <= 0) return true;
  return false;
}

export function isCompleteClipCapture(validCount: number, acceptedCount: number): boolean {
  return validCount < 2 || acceptedCount >= 2;
}

/**
 * Legacy vertical dual stacks only — new captures are already side-by-side landscape.
 *
 * Prefer false on ambiguity: a 3:4 / 4:3 single clip (e.g. 1080×1440) shares the
 * same aspect as the old mobile stack and must NOT be split into fake side-by-side.
 * New duals are landscape (width > height) and never need this path.
 */
export function isStackedDualScreenshotAspect(
  width: number,
  height: number
): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  // New side-by-side composites + all singles that are landscape.
  if (width >= height) return false;
  // ponytail: disable aspect-only split — false positives on single clips; upgrade
  // with capture metadata / seam detection if legacy stacked assets must reflow.
  return false;
}

