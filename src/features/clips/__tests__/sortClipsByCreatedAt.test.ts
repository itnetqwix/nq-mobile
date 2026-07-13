import { sortClipsByCreatedAtDesc } from "../sortClipsByCreatedAt";

describe("sortClipsByCreatedAtDesc", () => {
  it("puts newest createdAt first", () => {
    const sorted = sortClipsByCreatedAtDesc([
      { _id: "old", createdAt: "2026-01-01T00:00:00.000Z" },
      { _id: "new", createdAt: "2026-07-01T00:00:00.000Z" },
      { _id: "mid", createdAt: "2026-03-01T00:00:00.000Z" },
    ]);
    expect(sorted.map((c) => c._id)).toEqual(["new", "mid", "old"]);
  });
});
