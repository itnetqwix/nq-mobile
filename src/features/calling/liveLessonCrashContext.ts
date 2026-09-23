/**
 * Lightweight mid-lesson crash tags — written into heartbeat + incident payload
 * so process_killed reports show recording/clip/PC state without native stacks.
 */

export type LiveLessonCrashContext = {
  recordingLive?: boolean;
  clipCount?: number;
  filmstripCacheSize?: number;
  captureHostArmed?: boolean;
  iosPipArmed?: boolean;
  pcGeneration?: number;
  recoveryTrigger?: string | null;
};

let ctx: LiveLessonCrashContext = {};

export function setLiveLessonCrashContext(
  patch: Partial<LiveLessonCrashContext>
): void {
  ctx = { ...ctx, ...patch };
}

export function clearLiveLessonCrashContext(): void {
  ctx = {};
}

export function getLiveLessonCrashContext(): LiveLessonCrashContext {
  return { ...ctx };
}
