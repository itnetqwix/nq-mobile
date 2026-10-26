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

export type HeapBreadcrumb = {
  category: string;
  message: string;
  data?: Record<string, unknown>;
};

let ctx: LiveLessonCrashContext = {};
let heapTimer: ReturnType<typeof setInterval> | null = null;
let sink: ((ctx: LiveLessonCrashContext | null) => void) | null = null;
let breadcrumbSink: ((entry: HeapBreadcrumb) => void) | null = null;

/** Mirror every change to a crash reporter (Sentry) so native crashes carry lesson state. */
export function setLiveLessonCrashContextSink(
  fn: ((ctx: LiveLessonCrashContext | null) => void) | null
): void {
  sink = fn;
}

/** Mirror discrete lesson events (PC rebuilds, clip remounts) as crash-reporter breadcrumbs. */
export function setLiveLessonCrashBreadcrumbSink(
  fn: ((entry: HeapBreadcrumb) => void) | null
): void {
  breadcrumbSink = fn;
}

function emit(value: LiveLessonCrashContext | null): void {
  try {
    sink?.(value);
  } catch {
    /* crash tags are best-effort */
  }
}

/**
 * Hermes heap sizes in MB; undefined off Hermes or when unavailable.
 * `getInstrumentedStats()` is the real source (js_heapSize / js_allocatedBytes, numbers).
 * `getRuntimeProperties()` has no heap keys on current Hermes, which left every crash
 * event (MOBILE-APPLICATION-1/B/G) without a heap number — kept only as a fallback.
 */
export function readHermesHeapMb(): Pick<LiveLessonCrashContext, "jsHeapMb" | "jsHeapAllocatedMb"> {
  try {
    const hermes = (globalThis as {
      HermesInternal?: {
        getInstrumentedStats?: () => Record<string, unknown>;
        getRuntimeProperties?: () => Record<string, unknown>;
      };
    }).HermesInternal;
    const stats = hermes?.getInstrumentedStats?.();
    const props = hermes?.getRuntimeProperties?.();
    if (!stats && !props) return {};
    const mb = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round(n / 1_048_576) : undefined;
    };
    return {
      jsHeapMb: mb(stats?.js_heapSize ?? props?.["Heap Size"]),
      jsHeapAllocatedMb: mb(stats?.js_allocatedBytes ?? props?.["Allocated Bytes"]),
    };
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

/**
 * Sample Hermes heap right now (not on the 20s timer) and attach it to a named event —
 * a PC rebuild or a clip remount — so the next MOBILE-APPLICATION-1/B/C-style OOM/hang
 * carries a breadcrumb trail of heap size at each suspected allocation spike.
 */
export function sampleHeapBreadcrumb(
  event: string,
  extra?: Record<string, unknown>
): void {
  const heap = readHermesHeapMb();
  ctx = { ...ctx, ...heap };
  emit({ ...ctx });
  try {
    breadcrumbSink?.({
      category: "live_lesson_heap",
      message: event,
      data: { ...heap, ...extra },
    });
  } catch {
    /* breadcrumbs are best-effort */
  }
}
