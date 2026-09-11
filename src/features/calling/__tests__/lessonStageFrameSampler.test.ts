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
    expect(LESSON_STAGE_FRAME_SEGMENT).toBeLessThanOrEqual(200);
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
});
