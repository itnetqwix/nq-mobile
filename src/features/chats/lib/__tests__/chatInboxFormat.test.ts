import {
  applyInboxFilter,
  formatInboxTime,
  inboxCounts,
  withSenderPrefix,
} from "../chatInboxFormat";

const now = new Date(2026, 9, 19, 15, 0, 0); // Mon 19 Oct 2026, local time
const at = (y: number, m: number, d: number, h = 9, min = 5) => new Date(y, m, d, h, min).toISOString();

describe("formatInboxTime", () => {
  it("shows the clock time for today", () => {
    expect(formatInboxTime(at(2026, 9, 19), now, undefined, "en-US")).toMatch(/9:05\s?AM/);
  });
  it("shows Yesterday with the supplied label", () => {
    expect(formatInboxTime(at(2026, 9, 18), now, { yesterday: "Ayer" })).toBe("Ayer");
  });
  it("shows a weekday inside the last week", () => {
    expect(formatInboxTime(at(2026, 9, 15), now, undefined, "en-US")).toBe("Thu");
  });
  it("shows a short date after a week, adding the year when it differs", () => {
    expect(formatInboxTime(at(2026, 8, 1), now, undefined, "en-US")).toBe("Sep 1");
    expect(formatInboxTime(at(2025, 2, 3), now, undefined, "en-US")).toBe("Mar 3, 25");
  });
  it("is empty for missing or invalid input", () => {
    expect(formatInboxTime(undefined)).toBe("");
    expect(formatInboxTime("nope")).toBe("");
  });
});

describe("filters", () => {
  const items = [
    { id: 1, unreadCount: 2 },
    { id: 2, unreadCount: 0, isGroup: true },
    { id: 3, unreadCount: 5, isGroup: true },
  ];
  it("filters by unread and groups", () => {
    expect(applyInboxFilter(items, "unread").map((c) => c.id)).toEqual([1, 3]);
    expect(applyInboxFilter(items, "groups").map((c) => c.id)).toEqual([2, 3]);
    expect(applyInboxFilter(items, "all")).toHaveLength(3);
  });
  it("counts conversations, not messages", () => {
    expect(inboxCounts(items)).toEqual({ unread: 2, groups: 2 });
  });
});

describe("withSenderPrefix", () => {
  it("prefixes your own message", () => {
    expect(withSenderPrefix("see you", { isMine: true, isGroup: false, youLabel: "You" })).toBe("You: see you");
  });
  it("prefixes the sender's first name in groups only", () => {
    expect(withSenderPrefix("hi", { isMine: false, isGroup: true, senderName: "Sam Lee", youLabel: "You" })).toBe("Sam: hi");
    expect(withSenderPrefix("hi", { isMine: false, isGroup: false, senderName: "Sam Lee", youLabel: "You" })).toBe("hi");
  });
  it("leaves an empty preview alone", () => {
    expect(withSenderPrefix("", { isMine: true, isGroup: false, youLabel: "You" })).toBe("");
  });
});
