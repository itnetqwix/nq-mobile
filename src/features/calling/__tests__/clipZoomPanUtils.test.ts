import {
  clampPanForFrame,
  maxPanOffset,
  panFromNormalized,
  panToNormalized,
  visibleContainZoomCrop,
  zoomedSourceRect,
} from "../clipZoomPanUtils";

describe("clipZoomPanUtils", () => {
  it("allows no pan at zoom 1", () => {
    expect(maxPanOffset(200, 100, 1)).toEqual({ maxX: 0, maxY: 0 });
  });

  it("clamps pan to half excess at zoom 2 (pan outside scale)", () => {
    // Visual overflow at zoom 2 is W/2 each side → max pan = 100 on a 200-wide frame.
    expect(maxPanOffset(200, 100, 2)).toEqual({ maxX: 100, maxY: 50 });
    expect(clampPanForFrame({ x: 999, y: -999 }, 200, 100, 2)).toEqual({
      x: 100,
      y: -50,
    });
  });

  it("round-trips normalized pan", () => {
    const n = panToNormalized({ x: 100, y: 0 }, 200, 100, 2);
    expect(n).toEqual({ panNx: 1, panNy: 0 });
    expect(panFromNormalized(n.panNx, n.panNy, 200, 100, 2)).toEqual({
      x: 100,
      y: 0,
    });
  });

  it("crops the visible zoomed window (center and max pan)", () => {
    const mid = zoomedSourceRect(200, 100, 2);
    expect(mid.sx).toBeCloseTo(50);
    expect(mid.sw).toBeCloseTo(100);
    const left = zoomedSourceRect(200, 100, 2, 1, 0);
    expect(left.sx).toBeCloseTo(0);
  });

  it("letterboxed player keeps full video height at zoom 2", () => {
    const crop = visibleContainZoomCrop({
      videoW: 200,
      videoH: 100,
      boxW: 200,
      boxH: 200,
      zoom: 2,
    });
    expect(crop.sy).toBeCloseTo(0);
    expect(crop.sh).toBeCloseTo(100);
    expect(crop.sw).toBeCloseTo(100);
  });
});
