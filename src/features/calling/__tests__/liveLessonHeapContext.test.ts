import {
  clearLiveLessonCrashContext,
  getLiveLessonCrashContext,
  readHermesHeapMb,
  setLiveLessonCrashContext,
} from "../liveLessonCrashContext";

type G = { HermesInternal?: unknown };

describe("live lesson heap sampling (MOBILE-APPLICATION-1 diagnostics)", () => {
  afterEach(() => {
    clearLiveLessonCrashContext();
    delete (globalThis as G).HermesInternal;
    jest.useRealTimers();
  });

  it("reads Hermes heap sizes in MB and tolerates their absence", () => {
    expect(readHermesHeapMb()).toEqual({});
    (globalThis as G).HermesInternal = {
      getRuntimeProperties: () => ({ "Heap Size": "209715200", "Allocated Bytes": "104857600" }),
    };
    expect(readHermesHeapMb()).toEqual({ jsHeapMb: 200, jsHeapAllocatedMb: 100 });
  });

  it("prefers getInstrumentedStats (numeric js_heapSize / js_allocatedBytes)", () => {
    (globalThis as G).HermesInternal = {
      getInstrumentedStats: () => ({ js_heapSize: 314572800, js_allocatedBytes: 157286400 }),
      getRuntimeProperties: () => ({ Build: "Release" }),
    };
    expect(readHermesHeapMb()).toEqual({ jsHeapMb: 300, jsHeapAllocatedMb: 150 });
  });

  it("samples while a lesson is active and stops when it is cleared", () => {
    jest.useFakeTimers();
    (globalThis as G).HermesInternal = {
      getRuntimeProperties: () => ({ "Heap Size": "52428800", "Allocated Bytes": "26214400" }),
    };
    setLiveLessonCrashContext({ lessonId: "l1" });
    expect(getLiveLessonCrashContext().jsHeapMb).toBeUndefined();
    jest.advanceTimersByTime(20_000);
    expect(getLiveLessonCrashContext()).toMatchObject({ lessonId: "l1", jsHeapMb: 50, jsHeapAllocatedMb: 25 });
    clearLiveLessonCrashContext();
    expect(jest.getTimerCount()).toBe(0);
  });
});
