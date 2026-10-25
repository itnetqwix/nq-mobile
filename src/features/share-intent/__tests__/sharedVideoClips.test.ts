import {
  MAX_SHARED_VIDEOS,
  canOpenSharedUpload,
  shareIntentToClips,
} from "../sharedVideoClips";

const file = (over: Record<string, unknown> = {}) => ({
  fileName: "swing.mov",
  mimeType: "video/quicktime",
  path: "file:///private/group/swing.mov",
  size: 1234,
  width: null,
  height: null,
  duration: 3000,
  ...over,
});

describe("shareIntentToClips", () => {
  it("maps a shared video to a clip, converting ms to seconds", () => {
    const [clip] = shareIntentToClips({ files: [file()] as never });
    expect(clip.uri).toBe("file:///private/group/swing.mov");
    expect(clip.label).toBe("swing");
    expect(clip.durationSecs).toBe(3);
    expect(clip.fileSizeBytes).toBe(1234);
    expect(clip.mimeType).toBe("video/quicktime");
  });

  it("drops non-video files and handles empty input", () => {
    const photo = file({ fileName: "a.jpg", mimeType: "image/jpeg", path: "file:///a.jpg" });
    expect(shareIntentToClips({ files: [photo] as never })).toEqual([]);
    expect(shareIntentToClips({ files: null })).toEqual([]);
  });

  it("prefixes bare paths with file:// and caps the batch", () => {
    const many = Array.from({ length: MAX_SHARED_VIDEOS + 2 }, (_, i) =>
      file({ path: `/data/${i}.mp4`, fileName: `${i}.mp4`, mimeType: "video/mp4" })
    );
    const clips = shareIntentToClips({ files: many as never });
    expect(clips).toHaveLength(MAX_SHARED_VIDEOS);
    expect(clips[0].uri).toBe("file:///data/0.mp4");
    expect(new Set(clips.map((c) => c.id)).size).toBe(MAX_SHARED_VIDEOS);
  });
});

describe("canOpenSharedUpload", () => {
  it("requires sign-in, ready navigation and an unblocked account", () => {
    const ok = { signedIn: true, navReady: true, blockedByAccountState: false };
    expect(canOpenSharedUpload(ok)).toBe(true);
    expect(canOpenSharedUpload({ ...ok, signedIn: false })).toBe(false);
    expect(canOpenSharedUpload({ ...ok, navReady: false })).toBe(false);
    expect(canOpenSharedUpload({ ...ok, blockedByAccountState: true })).toBe(false);
  });
});
