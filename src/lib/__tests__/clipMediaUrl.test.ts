import {
  getAlternatePlaybackUrl,
  getClipPlaybackUrl,
  getClipThumbnailUrl,
} from "../clipMediaUrl";

describe("clipMediaUrl", () => {
  it("resolves locker clip keys via the data CDN", () => {
    const clip = { file_name: "clips/user123/1700000000_abcd.mp4" };
    expect(getClipPlaybackUrl(clip)).toBe(
      "https://data.netqwix.com/clips/user123/1700000000_abcd.mp4"
    );
  });

  it("resolves locker thumbnails via the data CDN", () => {
    const clip = { thumbnail: "thumbnails/user123/1700000000_abcd.jpg" };
    expect(getClipThumbnailUrl(clip)).toBe(
      "https://data.netqwix.com/thumbnails/user123/1700000000_abcd.jpg"
    );
  });

  it("offers S3 as alternate when primary is CDN", () => {
    const uri = "https://data.netqwix.com/clips/u/v.mp4";
    expect(getAlternatePlaybackUrl(uri)).toBe(
      "https://netqwix-prod.s3.us-east-2.amazonaws.com/clips/u/v.mp4"
    );
  });
});
