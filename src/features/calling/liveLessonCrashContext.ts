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
  /** Join-readiness media engine (`p2p` | `livekit`). */
  media?: "p2p" | "livekit";
  /** Hermes heap in MB, sampled while a lesson is active (MOBILE-APPLICATION-1: JS-heap OOM). */
  jsHeapMb?: number;
  jsHeapAllocatedMb?: number;
  /** Whole-process footprint (iOS) — the Hermes heap alone misses video/IOSurface memory. */
  footprintMb?: number;
  /** Headroom left before iOS refuses allocations; low values precede the Hermes OOM aborts. */
  availableMb?: number;
};

/** Below this much headroom a lesson sheds optional memory (clip filmstrips) before iOS aborts it. */
const LOW_HEADROOM_MB = 700;
const lowMemoryListeners = new Set<() => void>();

/** Subscribe to "headroom is low" (sampled while a lesson is active). Returns an unsubscribe. */
export function subscribeLowMemory(fn: () => void): () => void {
  lowMemoryListeners.add(fn);
  return () => {
    lowMemoryListeners.delete(fn);
  };
}

type MemoryReader = () => { footprintMb: number; availableMb: number } | null;
let memoryReader: MemoryReader | null = null;

/** Registered by the app (the native module can't be imported here without breaking unit tests). */
export function setLiveLessonMemoryReader(fn: MemoryReader | null): void {
  memoryReader = fn;
}

function readMemoryStats(): Pick<LiveLessonCrashContext, "footprintMb" | "availableMb"> {
  let s: ReturnType<MemoryReader> = null;
  try {
    s = memoryReader?.() ?? null;
  } catch {
    s = null;
  }
  if (!s) return {};
  return {
    footprintMb: s.footprintMb > 0 ? s.footprintMb : undefined,
    availableMb: s.availableMb > 0 ? s.availableMb : undefined,
  };
}

function notifyIfLowMemory(availableMb: number | undefined): void {
  if (availableMb === undefined || availableMb >= LOW_HEADROOM_MB) return;
  for (const fn of [...lowMemoryListeners]) {
    try {
      fn();
    } catch {
      /* shedding is best-effort */
    }
  }
}

const HEAP_SAMPLE_MS = 20_000;

export type HeapBreadcrumb = {
  category: string;
  message: string;
  data?: Record<string, unknown>;
};

let ctx: LiveLessonCrashContext = {};
let lessonActive = false;
let activeListener: ((active: boolean) => void) | null = null;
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

/** Called once when a lesson becomes active and once when it ends (not on every context patch). */
export function setLiveLessonActiveListener(fn: ((active: boolean) => void) | null): void {
  activeListener = fn;
}

function setLessonActive(active: boolean): void {
  if (lessonActive === active) return;
  lessonActive = active;
  try {
    activeListener?.(active);
  } catch {
    /* listeners are best-effort */
  }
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
    const mem = readMemoryStats();
    ctx = { ...ctx, ...readHermesHeapMb(), ...mem };
    emit({ ...ctx });
    notifyIfLowMemory(mem.availableMb);
  }, HEAP_SAMPLE_MS);
}

export function setLiveLessonCrashContext(
  patch: Partial<LiveLessonCrashContext>
): void {
  ctx = { ...ctx, ...patch };
  setLessonActive(true);
  emit({ ...ctx });
  startHeapSampling();
}

export function clearLiveLessonCrashContext(): void {
  if (heapTimer) clearInterval(heapTimer);
  heapTimer = null;
  ctx = {};
  setLessonActive(false);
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
  const heap = { ...readHermesHeapMb(), ...readMemoryStats() };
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
