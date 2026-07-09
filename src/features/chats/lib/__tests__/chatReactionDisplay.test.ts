import { groupedReactions } from "../chatReactionDisplay";

describe("chatReactionDisplay", () => {
  it("groups reactions by emoji", () => {
    expect(
      groupedReactions([
        { user_id: "a", emoji: "👍" },
        { user_id: "b", emoji: "👍" },
        { user_id: "c", emoji: "❤️" },
      ])
    ).toEqual([
      { emoji: "👍", count: 2 },
      { emoji: "❤️", count: 1 },
    ]);
  });
});
