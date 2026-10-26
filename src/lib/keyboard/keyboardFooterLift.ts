export type KeyboardFooterLiftOptions = {
  platform: "ios" | "android" | string;
  keyboardOpen: boolean;
  keyboardHeight: number;
  measuredOverlap: number;
};

/**
 * How far to lift a pinned modal footer above the keyboard.
 *
 * iOS pageSheet lives in its own window, so `measureInWindow` and
 * `keyboard.screenY` are different spaces — measured overlap is often 0
 * and the button sits behind the keyboard. Pad by keyboard height instead.
 * Android keeps the measured overlap so a resized window is not double-counted.
 */
export function keyboardFooterLift({
  platform,
  keyboardOpen,
  keyboardHeight,
  measuredOverlap,
}: KeyboardFooterLiftOptions): number {
  if (!keyboardOpen) return 0;
  if (platform === "ios") return Math.max(0, keyboardHeight);
  return Math.max(0, measuredOverlap);
}
