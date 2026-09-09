/**
 * Pure helpers for live-lesson timer display — kept in sync with web
 * `MeetingTimeRemaining` + `formatTimerSeconds`.
 */

export type TimerThresholdPalette = {
  success: string;
  warning: string;
  danger: string;
  timerWaiting: string;
};

const FIVE_MIN = 5 * 60;
const ONE_MIN = 60;

export function formatTimerSeconds(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--";
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function timerThresholdColor(
  remainingSeconds: number | null,
  bothUsersJoined: boolean,
  palette: TimerThresholdPalette
): string {
  if (typeof remainingSeconds !== "number" || Number.isNaN(remainingSeconds)) {
    return bothUsersJoined ? palette.success : palette.timerWaiting;
  }
  const s = Math.max(0, Math.floor(remainingSeconds));
  if (s > FIVE_MIN) return palette.success;
  if (s > ONE_MIN) return palette.warning;
  return palette.danger;
}

export function resolveTimerDisplay(opts: {
  waitingForStart: boolean;
  startingInSeconds: number | null;
  bothUsersJoined: boolean;
  remainingSeconds: number | null;
  status: string;
}): string {
  if (opts.waitingForStart) {
    return `0:${String(opts.startingInSeconds).padStart(2, "0")}`;
  }
  if (!opts.bothUsersJoined && opts.remainingSeconds == null && opts.status === "waiting") {
    return "00:00";
  }
  return formatTimerSeconds(opts.remainingSeconds);
}
