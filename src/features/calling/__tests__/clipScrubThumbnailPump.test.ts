import {
  createScrubThumbnailPump,
  fetchScrubThumb,
  scrubThumbImageSource,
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

  it("prefers uri thumb when available", async () => {
    const player = {
      generateThumbnailsAsync: async () => {
        await new Promise((r) => setTimeout(r, 200));
        return [{ id: "late" }];
      },
    };
    const thumb = await fetchScrubThumb({
      player,
      fallbackFetch: async (sec) => ({ uri: `file://fast-${sec}.jpg` }),
      sec: 2,
    });
    expect(thumb?.uri).toBe("file://fast-2.jpg");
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
    await new Promise((r) => setTimeout(r, 40));
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs[thumbs.length - 1]!.atSec).toBe(3);
    active = false;
    pump.clear();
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
    await new Promise((r) => setTimeout(r, 50));
    pump.request(2.5);
    await new Promise((r) => setTimeout(r, 50));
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
