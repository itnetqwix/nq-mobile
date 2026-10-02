import { shouldCapturePipTap } from "../pipGesture";

describe("PIP tap gesture", () => {
  const onFocus = jest.fn();

  it("captures a stationary tap for a visible focusable camera tile", () => {
    expect(
      shouldCapturePipTap({
        disabled: false,
        isHidden: false,
        focusOnTap: true,
        onFocus,
      })
    ).toBe(true);
  });

  it.each([
    { disabled: true, isHidden: false, focusOnTap: true, onFocus },
    { disabled: false, isHidden: true, focusOnTap: true, onFocus },
    { disabled: false, isHidden: false, focusOnTap: false, onFocus },
    {
      disabled: false,
      isHidden: false,
      focusOnTap: true,
      onFocus: undefined,
    },
  ])("does not capture unavailable tile taps", (state) => {
    expect(shouldCapturePipTap(state)).toBe(false);
  });

  it("wires the full secondary camera tile to swap the focused stream", () => {
    const fs = require("fs");
    const path = require("path");
    const source = fs.readFileSync(
      path.join(__dirname, "../meeting/MeetingCaptureVideoOverlays.tsx"),
      "utf8"
    );

    expect(source).toContain("focusOnTap={!!focusSecondaryStream}");
    expect(source).toContain("onFocus={focusSecondaryStream}");
  });
});
