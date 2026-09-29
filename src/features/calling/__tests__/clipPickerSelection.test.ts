import { CLIP_GRID, clipCardMetrics, nextClipSelection } from "../clipPickerSelection";

describe("clipCardMetrics", () => {
  it.each([320, 375, 430])("fits %i-wide screens in 3 columns", (width) => {
    const { cardWidth, thumbHeight } = clipCardMetrics(width);
    const { columns, gap, pad } = CLIP_GRID;
    expect(columns).toBe(3);
    expect(cardWidth * columns + gap * (columns - 1) + pad * 2).toBeLessThanOrEqual(width);
    expect(thumbHeight).toBeGreaterThan(0);
  });
});

describe("nextClipSelection", () => {
  it("adds until max", () => {
    expect(nextClipSelection([], "a", 2)).toEqual(["a"]);
    expect(nextClipSelection(["a"], "b", 2)).toEqual(["a", "b"]);
  });

  it("toggles off when already selected", () => {
    expect(nextClipSelection(["a", "b"], "a", 2)).toEqual(["b"]);
    expect(nextClipSelection(["a", "b"], "b", 2)).toEqual(["a"]);
  });

  it("FIFO-replaces oldest when at max", () => {
    expect(nextClipSelection(["a", "b"], "c", 2)).toEqual(["b", "c"]);
    expect(nextClipSelection(["b", "c"], "d", 2)).toEqual(["c", "d"]);
  });
});
