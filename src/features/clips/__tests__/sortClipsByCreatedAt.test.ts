import {
  clipActivityAtMs,
  formatClipCreatedAt,
  sortClipsByActivityDesc,
  sortClipsByCreatedAtDesc,
} from "../sortClipsByCreatedAt";

describe("sortClipsByCreatedAtDesc", () => {
  it("puts newest createdAt first", () => {
    const sorted = sortClipsByCreatedAtDesc([
      { _id: "old", createdAt: "2026-01-01T00:00:00.000Z" },
      { _id: "new", createdAt: "2026-07-01T00:00:00.000Z" },
      { _id: "mid", createdAt: "2026-03-01T00:00:00.000Z" },
    ]);
    expect(sorted.map((c) => c._id)).toEqual(["new", "mid", "old"]);
  });

  it("uses shared activity time before creation time", () => {
    const sorted = sortClipsByActivityDesc([
      { _id: "old-share", createdAt: "2026-07-10T00:00:00.000Z", shared_at: "2026-07-01T00:00:00.000Z" },
      { _id: "new-share", createdAt: "2026-01-01T00:00:00.000Z", shared_at: "2026-08-01T00:00:00.000Z" },
      { _id: "created-only", createdAt: "2026-06-01T00:00:00.000Z" },
    ]);
    expect(sorted.map((c) => c._id)).toEqual([
      "new-share",
      "old-share",
      "created-only",
    ]);
    expect(clipActivityAtMs(sorted[0]!)).toBe(
      new Date("2026-08-01T00:00:00.000Z").getTime()
    );
  });

  it("formats created-at for picker tiles", () => {
    expect(formatClipCreatedAt({ createdAt: "2026-11-20T14:30:00.000Z" })).toEqual(
      expect.stringContaining("20")
    );
    expect(formatClipCreatedAt({})).toBeNull();
  });
});
