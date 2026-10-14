import { mergeLatestMessagePage } from "../mergeLatestMessagePage";

const m = (id: string, minute: number) => ({
  _id: id,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
});

describe("mergeLatestMessagePage", () => {
  it("replaces the cache when there is no history or the page is short", () => {
    expect(mergeLatestMessagePage(undefined, [m("a", 1)], 3)).toEqual([m("a", 1)]);
    expect(mergeLatestMessagePage([m("old", 0), m("a", 1)], [m("a", 1)], 3)).toEqual([m("a", 1)]);
  });

  it("keeps older pages the user already loaded when the latest page is full", () => {
    const prev = [m("o1", 1), m("o2", 2), m("n1", 3), m("n2", 4), m("n3", 5)];
    const fresh = [m("n1", 3), m("n2", 4), m("n3", 5)];
    expect(mergeLatestMessagePage(prev, fresh, 3).map((x) => x._id)).toEqual(["o1", "o2", "n1", "n2", "n3"]);
  });

  it("drops rows inside the fresh window that the server no longer returns (deleted)", () => {
    const prev = [m("o1", 1), m("n1", 3), m("gone", 4), m("n3", 5)];
    const fresh = [m("n1", 3), m("n3", 5), m("n4", 6)];
    expect(mergeLatestMessagePage(prev, fresh, 3).map((x) => x._id)).toEqual(["o1", "n1", "n3", "n4"]);
  });
});
