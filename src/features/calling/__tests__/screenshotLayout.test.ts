import { resolveScreenshotClipPanes, isStackedDualScreenshotAspect } from "../screenshotLayout";

describe("resolveScreenshotClipPanes", () => {
  it("captures both panes in split view", () => {
    expect(resolveScreenshotClipPanes({ clipCount: 2, clipFocusIndex: null })).toEqual([
      0, 1,
    ]);
  });

  it("captures only the expanded pane", () => {
    expect(resolveScreenshotClipPanes({ clipCount: 2, clipFocusIndex: 1 })).toEqual([1]);
    expect(resolveScreenshotClipPanes({ clipCount: 2, clipFocusIndex: 0 })).toEqual([0]);
  });

  it("captures single clip as one pane", () => {
    expect(resolveScreenshotClipPanes({ clipCount: 1, clipFocusIndex: null })).toEqual([0]);
  });
});

describe("isStackedDualScreenshotAspect", () => {
  it("treats dual composites as stacked", () => {
    expect(isStackedDualScreenshotAspect(1080, 1440)).toBe(true);
    expect(isStackedDualScreenshotAspect(1280, 1440)).toBe(true);
  });

  it("keeps single landscape and tall frames intact", () => {
    expect(isStackedDualScreenshotAspect(1280, 720)).toBe(false);
    expect(isStackedDualScreenshotAspect(1080, 1920)).toBe(false);
  });
});
