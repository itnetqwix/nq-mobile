import {
  createScrubThumbnailPump,
  fetchScrubThumb,
  filmstripTimes,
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

  it("builds dense 250ms strip", () => {
    const times = filmstripTimes(1);
    expect(times).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});

describe("createScrubThumbnailPump", () => {
  it("converges on the latest requested second", async () => {
    const thumbs: Array<{ atSec: number }> = [];
    const player = {
      generateThumbnailsAsync: async (times: number | number[]) => {
        const t = Array.isArray(times) ? times[0]! : times;
        await Promise.resolve();
        return [{ id: t }];
      },
    };
    let active = true;
    const pump = createScrubThumbnailPump({
      player,
      isActive: () => active,
      onThumb: (thumb) => {
        if (thumb) thumbs.push({ atSec: thumb.atSec });
      },
    });
    pump.request(1);
    pump.request(2);
    pump.request(3);
    await new Promise((r) => setTimeout(r, 200));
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

  it("keeps pumping after a failed fetch (no hang)", async () => {
    let calls = 0;
    const player = {
      generateThumbnailsAsync: async () => {
        calls += 1;
        return [];
      },
    };
    const thumbs: Array<{ uri?: string }> = [];
    let active = true;
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: async (sec) => {
        if (sec < 2) return null;
        return { uri: `file://ok-${sec}.jpg` };
      },
      isActive: () => active,
      onThumb: (thumb) => {
        if (thumb) thumbs.push({ uri: thumb.uri });
      },
    });
    pump.request(1);
    await new Promise((r) => setTimeout(r, 250));
    pump.request(2.5);
    await new Promise((r) => setTimeout(r, 250));
    expect(calls).toBeGreaterThan(0);
    expect(thumbs.some((t) => t.uri?.includes("ok-"))).toBe(true);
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
  it("quantizes to 250ms", () => {
    expect(scrubCacheBucket(1.0)).toBe(1);
    expect(scrubCacheBucket(1.05)).toBe(1);
    expect(scrubCacheBucket(1.2)).toBe(1.25);
  });
});
