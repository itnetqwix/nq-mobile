import type { LessonNetworkMode } from "./hooks/useAdaptiveLessonNetwork";

export function shouldShowNetworkBanner(args: {
  mode: LessonNetworkMode;
  videoPausedForNetwork: boolean;
  partnerQualityLabel?: string | null;
}): boolean {
  const partnerWeak = !!args.partnerQualityLabel?.toLowerCase().includes("weak");
  if (args.videoPausedForNetwork || partnerWeak) return true;
  return args.mode === "slow" || args.mode === "offline";
}
