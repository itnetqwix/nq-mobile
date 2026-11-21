import { flattenNestedClipsForPicker } from "../clipListUtils";
import { sortClipsByCreatedAtDesc } from "../../../features/clips/sortClipsByCreatedAt";

describe("flattenNestedClipsForPicker", () => {
  it("keeps createdAt so booking pickers can list newest first", () => {
    const rows = flattenNestedClipsForPicker([
      {
        categoryId: "c1",
        categoryName: "Golf",
        subcategories: [
          {
            subcategoryId: "s1",
            subcategoryName: "Driver",
            clips: [
              { _id: "old", title: "A", createdAt: "2026-01-01T00:00:00.000Z" },
              { _id: "new", title: "B", createdAt: "2026-11-01T12:00:00.000Z" },
            ],
          },
        ],
      },
    ]);
    expect(rows.map((row) => row._id)).toEqual(["old", "new"]);
    expect(rows.map((row) => row.createdAt)).toEqual([
      "2026-01-01T00:00:00.000Z",
      "2026-11-01T12:00:00.000Z",
    ]);
    expect(sortClipsByCreatedAtDesc(rows).map((row) => row._id)).toEqual(["new", "old"]);
  });
});
