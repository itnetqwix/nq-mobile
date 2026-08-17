import {
  clampPanForFrame,
  maxPanOffset,
  panFromNormalized,
  panToNormalized,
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
});
