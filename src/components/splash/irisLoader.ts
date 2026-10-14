import type { ComponentType } from "react";
import type { IrisRevealProps } from "./IrisReveal";

let cached: ComponentType<IrisRevealProps> | null | undefined;

/**
 * Loads the Skia iris on demand. Called while the splash is frozen (before the app mounts) so the module
 * evaluation never lands mid-animation. Returns `null` if Skia can't be loaded, in which case the splash
 * falls back to a plain fade instead of failing the launch.
 */
export function getIrisReveal(): ComponentType<IrisRevealProps> | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = (require("./IrisReveal") as { default: ComponentType<IrisRevealProps> }).default;
  } catch {
    cached = null;
  }
  return cached;
}
