import { computeClusterFlags } from "../chatClusters";
import { linkify } from "../linkify";

describe("linkify", () => {
  it("returns one plain segment when there is no URL", () => {
    expect(linkify("hello there")).toEqual([{ text: "hello there" }]);
    expect(linkify("")).toEqual([{ text: "" }]);
  });

  it("extracts URLs and keeps sentence punctuation out of the link", () => {
    expect(linkify("see https://netqwix.com/plans/abc123, then reply")).toEqual([
      { text: "see " },
      { text: "https://netqwix.com/plans/abc123", url: "https://netqwix.com/plans/abc123" },
      { text: ", then reply" },
    ]);
  });

  it("adds a scheme to bare www links and handles several links", () => {
    const segs = linkify("a www.netqwix.com b https://x.io/y?z=1.");
    expect(segs.filter((s) => s.url).map((s) => s.url)).toEqual([
      "https://www.netqwix.com",
      "https://x.io/y?z=1",
    ]);
  });
});

describe("computeClusterFlags", () => {
  const at = (min: number) => new Date(Date.UTC(2026, 5, 1, 12, min)).toISOString();

  it("groups consecutive same-sender messages and splits on sender, gap or system card", () => {
    const flags = computeClusterFlags([
      { senderKey: "a", createdAt: at(0) },
      { senderKey: "a", createdAt: at(1) },
      { senderKey: "a", createdAt: at(30) }, // gap > 5 min
      { senderKey: "b", createdAt: at(31) },
      { senderKey: null, createdAt: at(32) }, // system card
      { senderKey: "b", createdAt: at(33) },
    ]);
    expect(flags.map((f) => [f.first, f.last])).toEqual([
      [true, false],
      [false, true],
      [true, true],
      [true, true],
      [true, true],
      [true, true],
    ]);
  });

  it("handles empty and single-message input", () => {
    expect(computeClusterFlags([])).toEqual([]);
    expect(computeClusterFlags([{ senderKey: "a", createdAt: at(0) }])).toEqual([{ first: true, last: true }]);
  });
});

import { isEmojiOnly } from "../emojiOnly";

describe("isEmojiOnly", () => {
  it("detects short emoji-only messages", () => {
    expect(isEmojiOnly("👍")).toBe(true);
    expect(isEmojiOnly("😂😂")).toBe(true);
    expect(isEmojiOnly("👍🏽")).toBe(true);
  });

  it("rejects text, mixed content and long runs", () => {
    expect(isEmojiOnly("great 👍")).toBe(false);
    expect(isEmojiOnly("")).toBe(false);
    expect(isEmojiOnly("😀😀😀😀")).toBe(false);
    expect(isEmojiOnly("hello")).toBe(false);
  });
});
