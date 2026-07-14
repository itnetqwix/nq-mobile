import {
  __resetScrubClipCacheForTests,
  getCachedScrubClipUri,
} from "../clipScrubLocalCache";

describe("clipScrubLocalCache", () => {
  afterEach(() => {
    __resetScrubClipCacheForTests();
  });

  it("returns non-http uris as-is", () => {
    expect(getCachedScrubClipUri("file:///tmp/a.mp4")).toBe("file:///tmp/a.mp4");
  });

  it("returns null for remote until downloaded", () => {
    expect(
      getCachedScrubClipUri("https://example.com/clip.mp4")
    ).toBeNull();
  });
});
