import { publishClipScrub, subscribeClipScrub, practiceScrubVideoId } from "../clipScrubBus";

describe("clipScrubBus", () => {
  it("delivers scrub events to subscribers (web currentTime parity)", () => {
    const seen: Array<{ videoId?: string; progressSec: number }> = [];
    const unsub = subscribeClipScrub((e) => {
      seen.push({ videoId: e.videoId, progressSec: e.progressSec });
    });
    publishClipScrub({ videoId: "clip-a", progressSec: 1.25, scrubbing: true });
    publishClipScrub({
      progressSec: 2,
      scrubbing: true,
      both: true,
      lockProgresses: [2, 1.5],
    });
    unsub();
    publishClipScrub({ videoId: "clip-a", progressSec: 9, scrubbing: false });
    expect(seen).toEqual([
      { videoId: "clip-a", progressSec: 1.25 },
      { videoId: undefined, progressSec: 2 },
    ]);
  });

  it("uses stable practice pane ids", () => {
    expect(practiceScrubVideoId(0)).toBe("practice-pane-0");
    expect(practiceScrubVideoId(1)).toBe("practice-pane-1");
  });
});
