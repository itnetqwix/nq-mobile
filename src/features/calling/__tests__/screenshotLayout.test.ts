import {
  isCompleteClipCapture,
  prefersLiveScreenshotCapture,
  resolveScreenshotClipPanes,
  isStackedDualScreenshotAspect,
} from "../screenshotLayout";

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

  it("locked dual (incl. while drawing) captures both panes unless one is expanded", () => {
    expect(resolveScreenshotClipPanes({ clipCount: 2, clipFocusIndex: null })).toEqual([
      0, 1,
    ]);
    expect(resolveScreenshotClipPanes({ clipCount: 2, clipFocusIndex: 1 })).toEqual([1]);
  });

  it("ignores a stale focus index that points past the loaded clips", () => {
    expect(resolveScreenshotClipPanes({ clipCount: 1, clipFocusIndex: 1 })).toEqual([0]);
  });
});

describe("isStackedDualScreenshotAspect", () => {
  it("never splits new side-by-side landscapes", () => {
    expect(isStackedDualScreenshotAspect(1923, 540)).toBe(false);
    expect(isStackedDualScreenshotAspect(1280, 720)).toBe(false);
  });

  it("keeps single frames intact (incl. 3:4 that matched legacy stack aspect)", () => {
    expect(isStackedDualScreenshotAspect(1080, 1440)).toBe(false);
    expect(isStackedDualScreenshotAspect(1080, 1920)).toBe(false);
    expect(isStackedDualScreenshotAspect(1280, 1440)).toBe(false);
  });
});

describe("isCompleteClipCapture", () => {
  it("rejects a dual-pane capture when one pane is missing", () => {
    expect(isCompleteClipCapture(2, 1)).toBe(false);
  });

  it("accepts a complete dual-pane capture and single-pane captures", () => {
    expect(isCompleteClipCapture(2, 2)).toBe(true);
    expect(isCompleteClipCapture(1, 1)).toBe(true);
  });
});

describe("prefersLiveScreenshotCapture", () => {
  it("grabs the live webcam when live-focus is on over clips", () => {
    expect(
      prefersLiveScreenshotCapture({
        hasClipStage: true,
        inLiveFocus: true,
        clipPaneCount: 2,
      })
    ).toBe(true);
  });

  it("uses clip panes when clips are on stage and live is not focused", () => {
    expect(
      prefersLiveScreenshotCapture({
        hasClipStage: true,
        inLiveFocus: false,
        clipPaneCount: 2,
      })
    ).toBe(false);
  });

  it("falls back to live when there is no clip stage", () => {
    expect(
      prefersLiveScreenshotCapture({
        hasClipStage: false,
        inLiveFocus: false,
        clipPaneCount: 0,
      })
    ).toBe(true);
  });
});
