/** Pure lesson-timer helpers (testable without React/socket). */

export const TIMER_BUFFER_SECONDS = 10;

export type LessonTimerSessionInput = {
  start_time?: string | Date | null;
  end_time?: string | Date | null;
  session_start_time?: string | null;
  session_end_time?: string | null;
  extended_session_end_time?: string | null;
  is_instant?: boolean;
  duration?: number | string | null;
  duration_minutes?: number;
  durationMinutes?: number;
} | null;

export type LessonTimerStatus = "waiting" | "running" | "paused" | "ended";

export function parseHHMMToMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function deriveDurationSeconds(session: LessonTimerSessionInput): number | null {
  if (!session) return null;

  const durationMinutes = session.duration_minutes ?? session.durationMinutes;

  if (session.is_instant) {
    if (typeof durationMinutes === "number" && durationMinutes > 0) {
      return Math.floor(durationMinutes * 60);
    }
  }

  const start = toDate(session.start_time);
  const end = toDate(session.extended_session_end_time) ?? toDate(session.end_time);
  if (start && end && end.getTime() > start.getTime()) {
    return Math.floor((end.getTime() - start.getTime()) / 1000);
  }
  const startMins = parseHHMMToMinutes(session.session_start_time);
  const endMins = parseHHMMToMinutes(
    session.extended_session_end_time ?? session.session_end_time
  );
  if (startMins != null && endMins != null) {
    let minutes = endMins - startMins;
    if (minutes < 0) minutes += 24 * 60;
    return Math.max(0, Math.floor(minutes * 60));
  }
  if (typeof session.duration === "number" && session.duration > 0) {
    return Math.floor(session.duration * 60);
  }
  if (typeof session.duration === "string") {
    const n = Number(session.duration);
    if (!Number.isNaN(n) && n > 0) return Math.floor(n * 60);
  }
  return null;
}

export function computeTimerRemainingAtTick(args: {
  baseRemainingSeconds: number;
  tickStartMs: number;
  nowMs: number;
}): number {
  const elapsed = Math.floor((args.nowMs - args.tickStartMs) / 1000);
  return Math.max(0, args.baseRemainingSeconds - elapsed);
}

export function computeFallbackRemainingSeconds(args: {
  durationSeconds: number;
  bothJoinedAtMs: number;
  nowMs: number;
  bufferSeconds?: number;
}): number {
  const buffer = args.bufferSeconds ?? TIMER_BUFFER_SECONDS;
  const anchor = args.bothJoinedAtMs + buffer * 1000;
  const elapsed = Math.floor((args.nowMs - anchor) / 1000);
  return Math.max(0, Math.min(args.durationSeconds, args.durationSeconds - elapsed));
}

export function shouldAutoStartInstantTimer(args: {
  isTrainer: boolean;
  isInstant: boolean;
  socketConnected: boolean;
  bothJoined: boolean;
  timerBufferElapsed: boolean;
  status: LessonTimerStatus;
  hasAuthoritativeRemaining: boolean;
  alreadyAutoStarted: boolean;
}): boolean {
  return (
    args.isTrainer &&
    args.isInstant &&
    args.socketConnected &&
    args.bothJoined &&
    args.timerBufferElapsed &&
    args.status === "waiting" &&
    !args.hasAuthoritativeRemaining &&
    !args.alreadyAutoStarted
  );
}

/** Client unlock for local fallback / instant auto-start — clips need interactive. */
export function computeTimerBufferElapsed(args: {
  clipsInteractive: boolean;
  sessionPhaseLive: boolean;
  hasSharedClips: boolean;
}): boolean {
  if (args.clipsInteractive) return true;
  if (args.sessionPhaseLive && !args.hasSharedClips) return true;
  return false;
}
