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

  it("prefers different orientation for dual half-pane vs expanded full pane", () => {
    // ClipPlayer re-resolves on layout so expand remounts the annotate contain box
    // to match VideoView (avoids a stuck center letterbox).
    const dual = resolveDisplayNaturalSize(390, 320, 1920, 1080);
    const expanded = resolveDisplayNaturalSize(390, 700, 1920, 1080);
    expect(dual).toEqual({ width: 1920, height: 1080 });
    expect(expanded).toEqual({ width: 1080, height: 1920 });
    expect(dual).not.toEqual(expanded);

    const dualBox = getObjectFitContainRect(390, 320, dual.width, dual.height)!;
    const expandWrong = getObjectFitContainRect(
      390,
      700,
      dual.width,
      dual.height
    )!;
    const expandRight = getObjectFitContainRect(
      390,
      700,
      expanded.width,
      expanded.height
    )!;
    // Locked dual orientation leaves a short center band; re-resolve fills the expand.
    expect(expandWrong.height).toBeLessThan(expandRight.height * 0.55);
    expect(expandRight.width * expandRight.height).toBeGreaterThan(
      expandWrong.width * expandWrong.height
    );
    expect(dualBox.width).toBeGreaterThan(0);
  });
});
