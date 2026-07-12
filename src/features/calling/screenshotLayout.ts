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
