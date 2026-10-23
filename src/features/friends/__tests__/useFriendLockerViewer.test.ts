import { flattenFriendClips, flattenFriendGamePlans } from "../friendLockerLogic";

describe("friend locker flatten", () => {
  it("keeps every clip from every subcategory", () => {
    const clips = flattenFriendClips([
      {
        categoryName: "Golf",
        subcategories: [
          { subcategoryName: "Drive", clips: [{ _id: "1", title: "A" }] },
          { subcategoryName: "Putt", clips: [{ _id: "2", title: "B" }, { _id: "3", title: "C" }] },
        ],
      },
    ]);
    expect(clips.map((c) => c._id)).toEqual(["1", "2", "3"]);
    expect(clips[1].categoryName).toBe("Golf");
    expect(clips[1].subcategoryName).toBe("Putt");
  });

  it("keeps every published game plan", () => {
    const plans = flattenFriendGamePlans([
      { _id: "2026-01-01", report: [{ _id: "p1", title: "Plan" }] },
      { _id: "2026-01-02", report: [{ _id: "p2" }, { _id: "p3" }] },
    ]);
    expect(plans).toHaveLength(3);
    expect(plans[0].groupDate).toBe("2026-01-01");
  });
});
