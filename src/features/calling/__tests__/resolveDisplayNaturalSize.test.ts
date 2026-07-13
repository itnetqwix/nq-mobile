import {
  getObjectFitContainRect,
  resolveDisplayNaturalSize,
} from "../annotationCoords";

describe("resolveDisplayNaturalSize", () => {
  it("keeps landscape codec size in a landscape frame", () => {
    const r = resolveDisplayNaturalSize(400, 200, 1920, 1080);
    expect(r).toEqual({ width: 1920, height: 1080 });
  });

  it("swaps landscape codec size when portrait frame fills better", () => {
    // Portrait phone + landscape-tagged track that actually displays as portrait.
    const r = resolveDisplayNaturalSize(390, 700, 1920, 1080);
    const keep = getObjectFitContainRect(390, 700, 1920, 1080)!;
    const swap = getObjectFitContainRect(390, 700, 1080, 1920)!;
    expect(swap.width * swap.height).toBeGreaterThan(keep.width * keep.height);
    expect(r).toEqual({ width: 1080, height: 1920 });
  });

  it("would flip orientation between dual half-pane and expanded full pane", () => {
    // ClipPlayer locks the first resolve so expand does not remount UV space.
    const dual = resolveDisplayNaturalSize(390, 320, 1920, 1080);
    const expanded = resolveDisplayNaturalSize(390, 700, 1920, 1080);
    expect(dual).toEqual({ width: 1920, height: 1080 });
    expect(expanded).toEqual({ width: 1080, height: 1920 });
    expect(dual).not.toEqual(expanded);
  });
});
