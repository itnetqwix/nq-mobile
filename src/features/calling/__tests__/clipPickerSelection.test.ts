import { nextClipSelection } from "../clipPickerSelection";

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
