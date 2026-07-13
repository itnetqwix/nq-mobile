import { createScrubThumbnailPump } from "../clipScrubThumbnailPump";

describe("createScrubThumbnailPump", () => {
  it("converges on the latest requested second", async () => {
    const calls: number[] = [];
    const thumbs: Array<{ atSec: number }> = [];
    const player = {
      generateThumbnailsAsync: async (times: number | number[]) => {
        const t = Array.isArray(times) ? times[0]! : times;
        calls.push(t);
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
    await new Promise((r) => setTimeout(r, 20));
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs[thumbs.length - 1]!.atSec).toBe(3);
    active = false;
    pump.clear();
    pump.dispose();
  });
});
