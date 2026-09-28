/**
 * Frame sampler caps — keep URI buffer + native compose batches small.
 */
import {
  LESSON_STAGE_FRAME_FPS_CAP,
  LESSON_STAGE_FRAME_MAX,
  LESSON_STAGE_FRAME_SEGMENT,
  startLessonStageFrameSampler,
} from "../lessonStageFrameSampler";

describe("lessonStageFrameSampler caps", () => {
  it("keeps fps/segment/max in a jetsam-safe range", () => {
    expect(LESSON_STAGE_FRAME_FPS_CAP).toBeLessThanOrEqual(12);
    expect(LESSON_STAGE_FRAME_SEGMENT).toBeLessThanOrEqual(50);
    expect(LESSON_STAGE_FRAME_MAX).toBeLessThanOrEqual(5_000);
    expect(LESSON_STAGE_FRAME_SEGMENT).toBeLessThan(LESSON_STAGE_FRAME_MAX);
  });

  it("flushes onSegment and returns only remaining frames on stop", async () => {
    const segments: string[][] = [];
    let n = 0;
    const handle = startLessonStageFrameSampler(
      async () => {
        n += 1;
        return `file:///frame-${n}.jpg`;
      },
      5,
      {
        segmentSize: 3,
        maxFrames: 8,
        onSegment: async (uris) => {
          segments.push([...uris]);
        },
      }
    );

    await new Promise((r) => setTimeout(r, 80));
    const remaining = await handle.stop();
    expect(segments.length).toBeGreaterThanOrEqual(1);
    expect(segments[0].length).toBe(3);
    expect(remaining.length).toBeLessThan(3);
  });

  it("measures real frame spacing and ignores paused time", async () => {
    let n = 0;
    const handle = startLessonStageFrameSampler(async () => {
      // Slower than the requested 10ms interval, like view-shot on device.
      await new Promise((r) => setTimeout(r, 30));
      n += 1;
      return `file:///frame-${n}.jpg`;
    }, 10);

    await new Promise((r) => setTimeout(r, 200));
    handle.pause();
    await new Promise((r) => setTimeout(r, 300));
    handle.resume();
    await new Promise((r) => setTimeout(r, 200));
    const frames = await handle.stop();

    expect(frames.length).toBeGreaterThan(4);
    expect(handle.frameDurationMs).toBeGreaterThanOrEqual(25);
    expect(handle.frameDurationMs).toBeLessThan(80);
  });
});
