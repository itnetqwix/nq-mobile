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
  /** Hermes heap in MB, sampled while a lesson is active (MOBILE-APPLICATION-1: JS-heap OOM). */
  jsHeapMb?: number;
  jsHeapAllocatedMb?: number;
};

const HEAP_SAMPLE_MS = 20_000;

let ctx: LiveLessonCrashContext = {};
let heapTimer: ReturnType<typeof setInterval> | null = null;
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

/** Hermes reports sizes as strings of bytes; undefined off Hermes or when unavailable. */
export function readHermesHeapMb(): Pick<LiveLessonCrashContext, "jsHeapMb" | "jsHeapAllocatedMb"> {
  try {
    const props = (globalThis as { HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> } })
      .HermesInternal?.getRuntimeProperties?.();
    if (!props) return {};
    const mb = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round(n / 1_048_576) : undefined;
    };
    return { jsHeapMb: mb(props["Heap Size"]), jsHeapAllocatedMb: mb(props["Allocated Bytes"]) };
  } catch {
    return {};
  }
}

function startHeapSampling(): void {
  if (heapTimer) return;
  heapTimer = setInterval(() => {
    ctx = { ...ctx, ...readHermesHeapMb() };
    emit({ ...ctx });
  }, HEAP_SAMPLE_MS);
}

export function setLiveLessonCrashContext(
  patch: Partial<LiveLessonCrashContext>
): void {
  ctx = { ...ctx, ...patch };
  emit({ ...ctx });
  startHeapSampling();
}

export function clearLiveLessonCrashContext(): void {
  if (heapTimer) clearInterval(heapTimer);
  heapTimer = null;
  ctx = {};
  emit(null);
}

export function getLiveLessonCrashContext(): LiveLessonCrashContext {
  return { ...ctx };
}
