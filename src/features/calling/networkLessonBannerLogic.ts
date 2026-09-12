import type { LessonNetworkMode } from "./hooks/useAdaptiveLessonNetwork";

/** Meet/Zoom-style: only surface when video was auto-paused or the device is offline. */
export function shouldShowNetworkBanner(args: {
  mode: LessonNetworkMode;
  videoPausedForNetwork: boolean;
  partnerQualityLabel?: string | null;
}): boolean {
  if (args.videoPausedForNetwork) return true;
  if (args.mode === "offline") return true;
  return false;
}
