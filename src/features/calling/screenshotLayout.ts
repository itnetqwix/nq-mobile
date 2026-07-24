/** Which clip panes to capture for the current on-screen layout. */
export function resolveScreenshotClipPanes(args: {
  clipCount: number;
  clipFocusIndex: 0 | 1 | null | undefined;
}): Array<0 | 1> {
  if (args.clipFocusIndex === 0 || args.clipFocusIndex === 1) {
    return [args.clipFocusIndex];
  }
  if (args.clipCount >= 2) return [0, 1];
  return [0];
}

/**
 * Dual-clip captures are stacked vertically then shown side-by-side in the PDF.
 * Mobile composite ≈ 1.33; web dual stack ≈ 1.125. Tall single frames must not split.
 */
export function isStackedDualScreenshotAspect(
  width: number,
  height: number
): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const ratio = height / width;
  if (ratio < 1.1 || ratio > 1.5) return false;
  const halfRatio = height / 2 / width;
  return halfRatio >= 0.45 && halfRatio <= 0.8;
}

