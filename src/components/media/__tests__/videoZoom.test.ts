import {
  fillZoomFor,
  frameTransform,
  isPortraitPhone,
  MAX_VIDEO_ZOOM,
  parseRecordingFraming,
  segmentAt,
} from "../videoZoom";

describe("fillZoomFor", () => {
  it("zooms a 16:9 lesson recording until it fills a portrait phone", () => {
    // 393x700 picture area, 1280x720 recording: contain = 393 wide, cover = 700 tall.
    const z = fillZoomFor(393, 700, 1280, 720);
    expect(z).toBeCloseTo(700 / (393 * 720 / 1280), 2);
  });

  it("never goes past the zoom ceiling", () => {
    expect(fillZoomFor(393, 2000, 1920, 200)).toBe(MAX_VIDEO_ZOOM);
  });

  it("uses 2x when the video is already about the screen's shape or its size is unknown", () => {
    expect(fillZoomFor(390, 844, 1170, 2532)).toBe(2);
    expect(fillZoomFor(390, 844, 0, 0)).toBe(2);
  });
});

describe("auto-framing", () => {
  const frame = { w: 1280, h: 720 };
  const camera = { t: 0, x: 0.359, y: 0.056, w: 0.281, h: 0.889 };
  const clip = { t: 5000, x: 0, y: 0.056, w: 1, h: 0.889 };

  it("zooms a portrait camera column until it nearly fills a phone", () => {
    const t = frameTransform(camera, frame, 393, 700);
    expect(t.zoom).toBeCloseTo(1 / camera.w, 1);
    expect(Math.abs(t.x)).toBeLessThan(1);
    expect(Math.abs(t.y)).toBeLessThan(1);
  });

  it("stays at full view for a wide clip", () => {
    expect(frameTransform(clip, frame, 393, 700)).toEqual({ zoom: 1, x: 0, y: 0 });
  });

  it("moves towards an off-centre rect without showing past the picture edge", () => {
    const t = frameTransform({ t: 0, x: 0, y: 0, w: 0.25, h: 1 }, frame, 393, 700);
    expect(t.x).toBeCloseTo((393 * t.zoom - 393) / 2, 5);
  });

  it("picks the segment playing at a time", () => {
    expect(segmentAt([camera, clip], 4999)).toBe(camera);
    expect(segmentAt([camera, clip], 5000)).toBe(clip);
    expect(segmentAt([], 0)).toBeNull();
  });

  it("only applies to an upright phone", () => {
    expect(isPortraitPhone(393, 700)).toBe(true);
    expect(isPortraitPhone(820, 1100)).toBe(false);
    expect(isPortraitPhone(700, 393)).toBe(false);
  });

  it("rejects unusable API payloads", () => {
    expect(parseRecordingFraming(null)).toBeNull();
    expect(parseRecordingFraming({ frame, segments: [{ t: "0" }] })).toBeNull();
    expect(parseRecordingFraming({ v: 1, frame, segments: [camera] })?.segments).toHaveLength(1);
  });
});
