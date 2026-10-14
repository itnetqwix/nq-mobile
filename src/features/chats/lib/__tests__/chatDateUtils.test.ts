import { formatChatDayLabel, groupMessagesByDayAsc } from "../chatDateUtils";

const labels = { today: "Hoy", yesterday: "Ayer", earlier: "Antes" };

describe("formatChatDayLabel", () => {
  it("uses the provided labels for today / yesterday / invalid dates", () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    expect(formatChatDayLabel(now.toISOString(), labels)).toBe("Hoy");
    expect(formatChatDayLabel(yesterday.toISOString(), labels)).toBe("Ayer");
    expect(formatChatDayLabel(undefined, labels)).toBe("Antes");
    expect(formatChatDayLabel("not-a-date", labels)).toBe("Antes");
  });

  it("defaults to English", () => {
    expect(formatChatDayLabel(new Date().toISOString())).toBe("Today");
  });
});

describe("groupMessagesByDayAsc", () => {
  it("passes labels through to the section titles", () => {
    const sections = groupMessagesByDayAsc([{ _id: "1", createdAt: new Date().toISOString() }], labels);
    expect(sections.map((s) => s.title)).toEqual(["Hoy"]);
  });
});
