import fs from "fs";
import path from "path";

const src = fs.readFileSync(path.join(__dirname, "../NativeMediaSurface.tsx"), "utf8");

// MOBILE-APPLICATION-9: a player per gallery page created AVURLAsset on the main thread all at once.
describe("NativeMediaSurface player mounting", () => {
  it("only mounts a native video player for the active page", () => {
    expect(src).toMatch(/export function shouldMountVideoPlayer\(mode: "image" \| "video", isActive: boolean\)/);
    expect(src).toMatch(/return mode === "video" && isActive;/);
    expect(src).toMatch(/mode === "video" && !shouldMountVideoPlayer\(mode, isActive\)/);
    // the inactive placeholder returns before <NativeVideoPlayer is rendered
    expect(src.indexOf("!shouldMountVideoPlayer(mode, isActive)")).toBeLessThan(src.indexOf("<NativeVideoPlayer"));
  });
});
