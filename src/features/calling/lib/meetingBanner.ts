import {
  LESSON_SESSION_PHASE,
  type LessonSessionPhase,
} from "../../../lib/sessions/sessionContract";

export type MeetingReadinessBannerInput = {
  clipsInteractive: boolean;
  bothInLesson: boolean;
  sessionPhase: LessonSessionPhase;
  countdownSecondsLeft: number | null;
  localReady: boolean;
  hasClips?: boolean;
};

export function buildReadinessBanner(
  input: MeetingReadinessBannerInput
): string | null {
  if (!input.bothInLesson) return null;
  if (input.clipsInteractive) return null;
  const hasClips = input.hasClips !== false;
  if (
    input.sessionPhase === LESSON_SESSION_PHASE.LIVE ||
    input.sessionPhase === LESSON_SESSION_PHASE.BUFFERING_VIDEO
  ) {
    if (!hasClips) return null;
    return input.localReady ? "Video Syncing..." : "Loading videos…";
  }
  if (
    input.sessionPhase === LESSON_SESSION_PHASE.COUNTDOWN &&
    input.countdownSecondsLeft != null
  ) {
    return `Both ready — starting in ${input.countdownSecondsLeft}s`;
  }
  if (input.sessionPhase === LESSON_SESSION_PHASE.BOTH_READY) {
    return "Both ready — starting soon…";
  }
  if (!hasClips) return null;
  if (input.localReady) return "Video Syncing...";
  return "Loading videos…";
}
