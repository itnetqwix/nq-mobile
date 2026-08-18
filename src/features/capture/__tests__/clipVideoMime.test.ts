import {
  describeRejectedCaptureVideo,
  normalizeCaptureVideoMime,
  resolveCaptureVideoMime,
  summarizeClipIssues,
} from "../clipVideoMime";

const MAX = 50 * 1024 * 1024;

describe("clip video mime", () => {
  it("maps aliases and empty MIME via extension", () => {
    expect(resolveCaptureVideoMime("video/x-m4v", "a.m4v")).toBe("video/mp4");
    expect(resolveCaptureVideoMime("application/octet-stream", "clip.MOV")).toBe(
      "video/quicktime"
    );
    expect(resolveCaptureVideoMime("video/x-msvideo", "game.avi")).toBe("video/x-msvideo");
    expect(resolveCaptureVideoMime("video/x-matroska", "clip.mkv")).toBe("video/x-matroska");
    expect(normalizeCaptureVideoMime("image/jpeg")).toBe("video/mp4");
  });

  it("rejects oversized and unsupported picks with per-file reasons", () => {
    expect(
      describeRejectedCaptureVideo({
        mimeType: "video/x-msvideo",
        fileName: "game.avi",
        fileSizeBytes: 10,
        maxBytes: MAX,
      })
    ).toBeNull();
    expect(
      describeRejectedCaptureVideo({
        mimeType: "video/unknown",
        fileName: "game.xyz",
        fileSizeBytes: 10,
        maxBytes: MAX,
      })
    ).toMatch(/MP4/);
    expect(
      describeRejectedCaptureVideo({
        mimeType: "video/mp4",
        fileName: "big.mp4",
        fileSizeBytes: MAX + 1,
        maxBytes: MAX,
      })
    ).toMatch(/50 MB/);
    expect(
      summarizeClipIssues([
        { name: "a.xyz", message: "Use MP4, MOV, WebM, MPEG, AVI, or MKV." },
        { name: "b.flv", message: "Use MP4, MOV, WebM, MPEG, AVI, or MKV." },
        { name: "big.mp4", message: "Over 50 MB." },
      ])
    ).toBe("a.xyz and b.flv: Use MP4, MOV, WebM, MPEG, AVI, or MKV. big.mp4: Over 50 MB.");
  });
});
