import {
  createScrubThumbnailPump,
  fetchScrubThumb,
  filmstripTimes,
  filmstripTimesNearFirst,
  keyframeTimes,
  nearestCachedThumb,
  scrubCacheBucket,
  scrubThumbImageSource,
  type ScrubThumb,
} from "../clipScrubThumbnailPump";

describe("fetchScrubThumb", () => {
  it("never hangs when both player and uri fail", async () => {
    const player = {
      generateThumbnailsAsync: async () => {
        await new Promise((r) => setTimeout(r, 5));
        return [];
      },
    };
    const thumb = await fetchScrubThumb({
      player,
      fallbackFetch: async () => null,
      sec: 1,
    });
    expect(thumb).toBeNull();
  });

  it("prefers fast player thumb over slow uri", async () => {
    const player = {
      generateThumbnailsAsync: async () => [{ id: "player" }],
    };
    const thumb = await fetchScrubThumb({
      player,
      fallbackFetch: async (sec) => {
        await new Promise((r) => setTimeout(r, 50));
        return { uri: `file://late-${sec}.jpg` };
      },
      sec: 2,
    });
    expect(thumb?.native).toEqual({ id: "player" });
  });

  it("does not wait on a slow uri fallback", async () => {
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

  it("builds dense filmstrip (~200ms buckets)", () => {
    const times = filmstripTimes(1);
    expect(times[0]).toBe(0);
    expect(times[times.length - 1]).toBe(1);
    expect(times.length).toBeGreaterThanOrEqual(5);
  });

  it("builds coarse keyframes for early scrub", () => {
    expect(keyframeTimes(2.84)).toEqual([
      0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 2.84,
    ]);
    expect(keyframeTimes(0.4)).toEqual([0, 0.4]);
  });

  it("orders filmstrip nearest to scrub finger first", () => {
    const near = filmstripTimesNearFirst(1, 0.6);
    expect(near[0]).toBeCloseTo(0.6, 5);
  });
});

describe("createScrubThumbnailPump", () => {
  it("paints mid-scrub from prewarmed cache only (no mid-drag fetch)", async () => {
    const thumbs: Array<{ atSec: number }> = [];
    const player = {
      generateThumbnailsAsync: async (times: number | number[]) => {
        const list = Array.isArray(times) ? times : [times];
        await Promise.resolve();
        return list.map((t) => ({ id: t }));
      },
    };
    let active = false;
    const pump = createScrubThumbnailPump({
      player,
      isActive: () => active,
      onThumb: (thumb) => {
        if (thumb) thumbs.push({ atSec: thumb.atSec });
      },
    });
    pump.prewarm(3);
    await new Promise((r) => setTimeout(r, 200));
    active = true;
    pump.request(1);
    pump.request(2);
    pump.request(3);
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs[thumbs.length - 1]!.atSec).toBe(3);
    active = false;
    pump.clear();
    pump.dispose();
  });

  it("serves nearest cached frame on miss so scrub never blanks", async () => {
    const player = {
      generateThumbnailsAsync: async (times: number | number[]) => {
        if (Array.isArray(times)) {
          return times.map((t) => ({ id: t }));
        }
        if (times > 0.6) return [];
        return [{ id: times }];
      },
    };
    const thumbs: ScrubThumb[] = [];
    let active = false;
    const pump = createScrubThumbnailPump({
      player,
      isActive: () => active,
      onThumb: (thumb) => {
        if (thumb) thumbs.push(thumb);
      },
    });
    pump.prewarm(1);
    await new Promise((r) => setTimeout(r, 150));
    active = true;
    pump.request(0.1);
    await new Promise((r) => setTimeout(r, 40));
    pump.request(0.9); // miss exact → nearest still
    await new Promise((r) => setTimeout(r, 200));
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs.some((t) => t.atSec === 0.9)).toBe(true);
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
      fallbackFetch: async (sec) => ({ uri: `file://ok-${sec}.jpg` }),
      isActive: () => active,
      onThumb: () => undefined,
    });
    pump.request(1);
    pump.request(2.5);
    await new Promise((r) => setTimeout(r, 250));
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
  it("quantizes to ~200ms buckets", () => {
    expect(scrubCacheBucket(1.0)).toBe(1);
    expect(scrubCacheBucket(1.05)).toBe(1);
    expect(scrubCacheBucket(1.2)).toBeCloseTo(1.2, 10);
  });
});
