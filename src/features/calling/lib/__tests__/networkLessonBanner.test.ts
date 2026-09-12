import { shouldShowNetworkBanner } from "../../networkLessonBannerLogic";

describe("shouldShowNetworkBanner", () => {
  it("shows when video was auto-paused for network", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "slow",
        videoPausedForNetwork: true,
        partnerQualityLabel: null,
      })
    ).toBe(true);
  });

  it("shows when offline", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "offline",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(true);
  });

  it("hides for fair/slow without video pause", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "fair",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
    expect(
      shouldShowNetworkBanner({
        mode: "slow",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
  });

  it("hides for partner-weak alone", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "normal",
        videoPausedForNetwork: false,
        partnerQualityLabel: "Weak",
      })
    ).toBe(false);
  });

  it("hides in normal mode with no pause", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "normal",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
  });
});
