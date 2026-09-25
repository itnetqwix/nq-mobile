import {
  __resetScrubClipCacheForTests,
  getCachedClipUri,
  getCachedScrubClipUri,
  prewarmBookingClipUrls,
} from "../clipScrubLocalCache";

describe("clipScrubLocalCache / playback cache", () => {
  afterEach(() => {
    __resetScrubClipCacheForTests();
  });

  it("returns non-http uris as-is", () => {
    expect(getCachedClipUri("file:///tmp/a.mp4")).toBe("file:///tmp/a.mp4");
    expect(getCachedScrubClipUri("file:///tmp/a.mp4")).toBe("file:///tmp/a.mp4");
  });

  it("returns null for remote until downloaded", () => {
    expect(getCachedClipUri("https://example.com/clip.mp4")).toBeNull();
  });

  it("prewarmBookingClipUrls is a no-op for empty / non-http", () => {
    expect(() =>
      prewarmBookingClipUrls([null, "", "file:///local.mp4"], 2)
    ).not.toThrow();
  });
});
