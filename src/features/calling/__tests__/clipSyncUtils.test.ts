import {
  clipConvertLabel,
  clipListHasProcessing,
  clipPlaybackIssueText,
  isPlayableVideoClip,
  nestedClipGroupsHaveProcessing,
  reconcileIncomingPeerClips,
  sameClipSelectionIds,
} from "../clipSyncUtils";

describe("clipSyncUtils", () => {
  it("compares clip selections by ordered ids", () => {
    expect(
      sameClipSelectionIds(
        [{ _id: "clip-a" }, { _id: "clip-b" }],
        [{ _id: "clip-a" }, { _id: "clip-b" }]
      )
    ).toBe(true);
    expect(
      sameClipSelectionIds(
        [{ _id: "clip-a" }, { _id: "clip-b" }],
        [{ _id: "clip-b" }, { _id: "clip-a" }]
      )
    ).toBe(false);
  });

  it("keeps the active clip while surfacing a newly shared peer clip", () => {
    expect(
      reconcileIncomingPeerClips(
        [
          { _id: "clip-a", playbackUrl: "a.mp4" },
          { _id: "clip-b", playbackUrl: "b.mp4" },
        ],
        [{ _id: "clip-c", playbackUrl: "c.mp4" }],
        "clip-b"
      )
    ).toEqual([
      { _id: "clip-b", playbackUrl: "b.mp4" },
      { _id: "clip-c", playbackUrl: "c.mp4" },
    ]);
  });

  it("returns incoming clips unchanged when the selection ids already match", () => {
    const incoming = [
      { _id: "clip-a", playbackUrl: "new-a.mp4" },
      { _id: "clip-b", playbackUrl: "new-b.mp4" },
    ];
    expect(
      reconcileIncomingPeerClips(
        [
          { _id: "clip-a", playbackUrl: "old-a.mp4" },
          { _id: "clip-b", playbackUrl: "old-b.mp4" },
        ],
        incoming,
        "clip-a"
      )
    ).toEqual(incoming);
  });

  it("blocks processing and failed clips from lesson playback", () => {
    expect(
      isPlayableVideoClip({
        _id: "clip-a",
        playback_status: "processing",
        playbackUrl: "https://data.netqwix.com/clips/a.mp4",
      })
    ).toBe(false);
    expect(
      isPlayableVideoClip({
        _id: "clip-b",
        playback_status: "failed",
        playbackUrl: "https://data.netqwix.com/clips/b.mp4",
      })
    ).toBe(false);
    expect(
      isPlayableVideoClip({
        _id: "clip-c",
        playback_status: "ready",
        playbackUrl: "https://data.netqwix.com/clips/c.mp4",
      })
    ).toBe(true);
  });

  it("explains processing and failed clip states clearly", () => {
    expect(clipPlaybackIssueText({ playback_status: "processing" }).title).toMatch(/converting/i);
    expect(
      clipPlaybackIssueText({
        playback_status: "failed",
        playback_error: "Old camera container not supported by ffmpeg build.",
      }).message
    ).toContain("Old camera container");
  });

  it("detects converting clips in locker groups", () => {
    expect(
      nestedClipGroupsHaveProcessing([
        {
          subcategories: [
            { clips: [{ playback_status: "ready" }, { playback_status: "processing" }] },
          ],
        },
      ])
    ).toBe(true);
    expect(clipListHasProcessing([{ playback_status: "ready" }])).toBe(false);
  });

  it("formats convert progress for the locker", () => {
    expect(clipConvertLabel({ playback_status: "processing" })).toMatch(/waiting/i);
    expect(clipConvertLabel({ playback_status: "processing", playback_progress: 42 })).toBe(
      "Converting 42%"
    );
  });
});
