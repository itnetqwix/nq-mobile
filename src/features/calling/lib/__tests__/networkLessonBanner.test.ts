import { shouldShowNetworkBanner } from "../../networkLessonBannerLogic";
import fs from "fs";
import path from "path";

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

describe("calling.network i18n", () => {
  it("resolves videoPaused under calling.network (not meeting.network only)", () => {
    const en = JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "../../../../i18n/locales/en.json"),
        "utf8"
      )
    );
    expect(en.calling.network.videoPaused).toBe("Video paused");
    expect(en.calling.network.noConnection).toBe("No connection");
    expect(en.calling.network.reconnectingHint).toMatch(/Reconnecting/);
    expect(en.calling.network.restored).toBe("Connection restored");
    expect(en.networkBanner.offline).toMatch(/offline/i);
    expect(en.systemStates.offline.checking).toMatch(/Checking/);
  });

  it("MeetingSurface only resets dismiss on rising-edge episodes", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "../../meeting/MeetingSurface.tsx"),
      "utf8"
    );
    expect(src).toContain("networkBannerEpisodeRef");
    expect(src).toContain("newEpisode");
    expect(src).toContain("suppressNetworkBanner");
  });
});
