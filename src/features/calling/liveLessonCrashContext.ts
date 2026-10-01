/**
 * Lightweight mid-lesson crash tags — written into heartbeat + incident payload
 * so process_killed reports show recording/clip/PC state without native stacks.
 */

export type LiveLessonCrashContext = {
  lessonId?: string;
  recordingLive?: boolean;
  clipCount?: number;
  filmstripCacheSize?: number;
  captureHostArmed?: boolean;
  iosPipArmed?: boolean;
  pcGeneration?: number;
  recoveryTrigger?: string | null;
};

let ctx: LiveLessonCrashContext = {};
let sink: ((ctx: LiveLessonCrashContext | null) => void) | null = null;

/** Mirror every change to a crash reporter (Sentry) so native crashes carry lesson state. */
export function setLiveLessonCrashContextSink(
  fn: ((ctx: LiveLessonCrashContext | null) => void) | null
): void {
  sink = fn;
}

function emit(value: LiveLessonCrashContext | null): void {
  try {
    sink?.(value);
  } catch {
    /* crash tags are best-effort */
  }
}

export function setLiveLessonCrashContext(
  patch: Partial<LiveLessonCrashContext>
): void {
  ctx = { ...ctx, ...patch };
  emit({ ...ctx });
}

export function clearLiveLessonCrashContext(): void {
  ctx = {};
  emit(null);
}

export function getLiveLessonCrashContext(): LiveLessonCrashContext {
  return { ...ctx };
}
