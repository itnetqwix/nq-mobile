import { shouldShowNetworkBanner } from "../../networkLessonBannerLogic";

describe("shouldShowNetworkBanner", () => {
  it("suppresses fair local warnings when video is still on", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "fair",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(false);
  });

  it("shows when local video was actually paused for network", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "fair",
        videoPausedForNetwork: true,
        partnerQualityLabel: null,
      })
    ).toBe(true);
  });

  it("shows for real slow or offline modes", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "slow",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(true);
    expect(
      shouldShowNetworkBanner({
        mode: "offline",
        videoPausedForNetwork: false,
        partnerQualityLabel: null,
      })
    ).toBe(true);
  });

  it("shows when the partner quality label is weak", () => {
    expect(
      shouldShowNetworkBanner({
        mode: "normal",
        videoPausedForNetwork: false,
        partnerQualityLabel: "Weak",
      })
    ).toBe(true);
  });
});
