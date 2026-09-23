import {
  createScrubThumbnailPump,
  fetchScrubThumb,
  filmstripTimes,
  filmstripTimesInWindow,
  filmstripTimesNearFirst,
  FILMSTRIP_MAX_CACHE,
  FILMSTRIP_WINDOW_SEC,
  keyframeTimes,
  nearestCachedThumb,
  nearestStripIndex,
  scrubCacheBucket,
  scrubThumbImageSource,
  type ScrubThumb,
} from "../clipScrubThumbnailPump";

describe("fetchScrubThumb", () => {
  it("returns cached still immediately", async () => {
    const cache = new Map<number, ScrubThumb>();
    cache.set(scrubCacheBucket(1), { native: { id: "cached" }, atSec: 1 });
    const player = {
      generateThumbnailsAsync: async () => {
        throw new Error("should not fetch");
      },
    };
    const thumb = await fetchScrubThumb({ player, sec: 1.02, cache });
    expect(thumb?.native).toEqual({ id: "cached" });
  });

  it("uses player when no uri fallback", async () => {
    const player = {
      generateThumbnailsAsync: async () => [{ id: "player" }],
    };
    const thumb = await fetchScrubThumb({
      player,
      sec: 1,
      budgetMs: 500,
    });
    expect(thumb?.native).toEqual({ id: "player" });
  });

  it("does not wait forever on a slow uri fallback", async () => {
    const player = {
      generateThumbnailsAsync: async () => [],
    };
    const t0 = Date.now();
    const thumb = await fetchScrubThumb({
      player,
      fallbackFetch: async () => {
        await new Promise((r) => setTimeout(r, 2000));
        return { uri: "file://too-late.jpg" };
      },
      sec: 1,
      budgetMs: 120,
      uriBudgetMs: 400,
    });
    expect(thumb).toBeNull();
    expect(Date.now() - t0).toBeLessThan(800);
  });

  it("falls back to nearest cache when fetch fails", async () => {
    const cache = new Map<number, ScrubThumb>();
    cache.set(0.5, { native: { id: "near" }, atSec: 0.5 });
    const player = {
      generateThumbnailsAsync: async () => [],
    };
    const thumb = await fetchScrubThumb({
      player,
      sec: 1.4,
      cache,
    });
    expect(thumb?.native).toEqual({ id: "near" });
    expect(thumb?.atSec).toBe(1.4);
  });
});

describe("nearestCachedThumb / filmstripTimes", () => {
  it("picks closest bucket", () => {
    const cache = new Map<number, ScrubThumb>();
    cache.set(0, { native: { id: 0 }, atSec: 0 });
    cache.set(1, { native: { id: 1 }, atSec: 1 });
    expect(nearestCachedThumb(cache, 0.9)?.native).toEqual({ id: 1 });
    expect(nearestCachedThumb(cache, 0.1)?.native).toEqual({ id: 0 });
  });

  it("builds windowed filmstrip (~5fps densify, not full-clip 20fps)", () => {
    const times = filmstripTimes(1);
    expect(times[0]).toBeGreaterThanOrEqual(0);
    expect(times[times.length - 1]).toBeLessThanOrEqual(1);
    // 8s window collapsed into 1s clip → ~0.2s steps ≈ 6 cells, not 21.
    expect(times.length).toBeLessThanOrEqual(12);
    expect(times.length).toBeGreaterThanOrEqual(4);
  });

  it("builds ~5fps keyframe seed", () => {
    expect(keyframeTimes(1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(keyframeTimes(0.3)).toEqual([0, 0.3]);
  });

  it("orders filmstrip nearest to scrub finger first", () => {
    const near = filmstripTimesNearFirst(1, 0.6);
    expect(near[0]).toBeCloseTo(0.6, 5);
  });

  it("caps densify window away from clip edges", () => {
    const times = filmstripTimesInWindow(120, 60);
    expect(times[0]).toBeGreaterThanOrEqual(60 - FILMSTRIP_WINDOW_SEC - 0.01);
    expect(times[times.length - 1]).toBeLessThanOrEqual(60 + FILMSTRIP_WINDOW_SEC + 0.01);
    // ±8s @ 0.2s ≈ 81 cells — still far below full-clip 20fps.
    expect(times.length).toBeLessThanOrEqual(FILMSTRIP_MAX_CACHE + 5);
    expect(times.length).toBeLessThan(200);
  });
});

describe("createScrubThumbnailPump", () => {
  it("fills strip from idle URI prewarm (windowed densify)", async () => {
    const stripSnapshots: Array<{ atSec: number; uri: string }[]> = [];
    const player = {
      generateThumbnailsAsync: async () => [],
    };
    let active = false;
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: async (sec) => ({ uri: `file://f-${sec.toFixed(1)}.jpg` }),
      isActive: () => active,
      onThumb: () => undefined,
      onStripUpdate: (entries) => {
        stripSnapshots.push(entries);
      },
    });
    pump.prewarm(1);
    await new Promise((r) => setTimeout(r, 400));
    expect(pump.cacheSize?.() ?? 0).toBeGreaterThanOrEqual(4);
    expect(stripSnapshots.length).toBeGreaterThan(0);
    const entries = pump.stripEntries?.() ?? [];
    expect(entries.some((e) => Math.abs(e.atSec - 0.5) < 0.15)).toBe(true);
    // Mid-scrub request is cache hit only — no React onThumb paint.
    active = true;
    pump.request(0.55);
    expect(pump.cacheSize?.() ?? 0).toBeGreaterThanOrEqual(4);
    active = false;
    pump.dispose();
  });

  it("does not fetch thumbs while scrubbing (hang guard)", async () => {
    let calls = 0;
    const player = {
      generateThumbnailsAsync: async () => {
        calls += 1;
        return [];
      },
    };
    let active = true;
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: async (sec) => {
        calls += 1;
        return { uri: `file://ok-${sec}.jpg` };
      },
      isActive: () => active,
      onThumb: () => undefined,
    });
    pump.request(1);
    pump.request(2.5);
    await new Promise((r) => setTimeout(r, 150));
    expect(calls).toBe(0);
    active = false;
    pump.dispose();
  });
});

describe("scrubThumbImageSource", () => {
  it("prefers uri then native", () => {
    expect(scrubThumbImageSource(null)).toBeNull();
    expect(scrubThumbImageSource({ atSec: 1, uri: "file://x.jpg" })).toEqual({
      uri: "file://x.jpg",
    });
    expect(scrubThumbImageSource({ atSec: 1, native: { id: 1 } })).toEqual({ id: 1 });
  });
});

describe("scrubCacheBucket", () => {
  it("quantizes to ~50ms buckets", () => {
    expect(scrubCacheBucket(1.0)).toBe(1);
    expect(scrubCacheBucket(1.02)).toBe(1);
    expect(scrubCacheBucket(1.04)).toBeCloseTo(1.05, 10);
  });
});

describe("nearestStripIndex", () => {
  it("picks closest time index", () => {
    const times = [0, 0.4, 0.8, 1.2];
    expect(nearestStripIndex(times, 0)).toBe(0);
    expect(nearestStripIndex(times, 0.35)).toBe(1);
    expect(nearestStripIndex(times, 0.9)).toBe(2);
    expect(nearestStripIndex(times, 99)).toBe(3);
    expect(nearestStripIndex([], 1)).toBe(0);
  });
});
