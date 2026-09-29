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
  // The timer chip already shows "STARTING 0:0x" — a second countdown banner just clutters the top.
  if (
    input.sessionPhase === LESSON_SESSION_PHASE.COUNTDOWN &&
    input.countdownSecondsLeft != null
  ) {
    return null;
  }
  if (input.sessionPhase === LESSON_SESSION_PHASE.BOTH_READY) {
    return "Both ready — starting soon…";
  }
  if (!hasClips) return null;
  if (input.localReady) return "Video Syncing...";
  return "Loading videos…";
}

/** Mid-lesson stall UI — does not flip sessionPhase / clipsInteractive. */
export type ClipStallBannerInput = {
  localBuffering: boolean;
  peerBuffering: boolean;
};

export function buildClipStallBanner(
  input: ClipStallBannerInput
): string | null {
  if (input.localBuffering) return "Buffering…";
  if (input.peerBuffering) return "Waiting for partner's video…";
  return null;
}
