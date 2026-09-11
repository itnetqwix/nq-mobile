import { shouldShowNetworkBanner } from "../../networkLessonBannerLogic";

describe("shouldShowNetworkBanner", () => {
  it("never shows (banner UX removed)", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "fair",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
    expect(
      shouldShowNetworkBanner({
        mode: "fair",
        videoPausedForNetwork: true,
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
    expect(
      shouldShowNetworkBanner({
        mode: "offline",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
    expect(
      shouldShowNetworkBanner({
        mode: "normal",
        videoPausedForNetwork: false,
        partnerQualityLabel: "Weak",
      })
    ).toBe(false);
  });
});
