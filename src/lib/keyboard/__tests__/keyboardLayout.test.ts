import { keyboardFooterLift } from "../keyboardFooterLift";

describe("keyboardFooterLift", () => {
  it("stays put when the keyboard is closed", () => {
    expect(
      keyboardFooterLift({
        platform: "ios",
        keyboardOpen: false,
        keyboardHeight: 336,
        measuredOverlap: 80,
      })
    ).toBe(0);
  });

  it("uses keyboard height on iOS page sheets even when measure failed", () => {
    expect(
      keyboardFooterLift({
        platform: "ios",
        keyboardOpen: true,
        keyboardHeight: 336,
        measuredOverlap: 0,
      })
    ).toBe(336);
  });

  it("uses measured overlap on Android so a resized window is not double-padded", () => {
    expect(
      keyboardFooterLift({
        platform: "android",
        keyboardOpen: true,
        keyboardHeight: 300,
        measuredOverlap: 0,
      })
    ).toBe(0);
    expect(
      keyboardFooterLift({
        platform: "android",
        keyboardOpen: true,
        keyboardHeight: 300,
        measuredOverlap: 180,
      })
    ).toBe(180);
  });
});
