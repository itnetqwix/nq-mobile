import type { LessonNetworkMode } from "./hooks/useAdaptiveLessonNetwork";

/** Banner UX removed — adaptive network behavior still runs without the strip. */
export function shouldShowNetworkBanner(_args: {
  mode: LessonNetworkMode;
  videoPausedForNetwork: boolean;
  partnerQualityLabel?: string | null;
}): boolean {
  return false;
}
