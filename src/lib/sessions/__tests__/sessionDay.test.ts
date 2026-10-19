import { dayRelation, groupSessionsByDay, localDayKey, parseCalendarCollapsed, sessionDayKey } from "../sessionDay";

describe("sessionDay", () => {
  it("formats the local day, not the UTC day", () => {
    // Local constructor: 23:30 on 5 Mar local time is still 5 Mar locally,
    // even where toISOString() would roll into 6 Mar (UTC+ zones differ).
    expect(localDayKey(new Date(2026, 2, 5, 23, 30))).toBe("2026-03-05");
    expect(localDayKey(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
  });

  it("keys a session by the local day of its absolute start", () => {
    const start = new Date(2026, 5, 9, 22, 15);
    expect(sessionDayKey({ start_time: start.toISOString() })).toBe("2026-06-09");
  });

  it("returns null when a session has no usable start", () => {
    expect(sessionDayKey({})).toBeNull();
    expect(sessionDayKey({ start_time: "not-a-date" })).toBeNull();
  });

  it("restores the calendar preference correctly", () => {
    expect(parseCalendarCollapsed("1")).toBe(true);
    expect(parseCalendarCollapsed("0")).toBe(false);
    expect(parseCalendarCollapsed(null)).toBe(false);
    expect(parseCalendarCollapsed(undefined)).toBe(false);
  });

  it("groups consecutive sessions by local day and keeps unknown-start sessions", () => {
    const at = (d: number, h: number) => ({ start_time: new Date(2026, 5, d, h).toISOString() });
    const a = at(9, 8), b = at(9, 17), c = at(10, 9), none = {};
    const groups = groupSessionsByDay([a, b, c, none]);
    expect(groups.map((g) => g.dayKey)).toEqual(["2026-06-09", "2026-06-10", null]);
    expect(groups[0].sessions).toEqual([a, b]);
  });

  it("relates a day to today and tomorrow, including month rollover", () => {
    const now = new Date(2026, 0, 31, 23, 50);
    expect(dayRelation("2026-01-31", now)).toBe("today");
    expect(dayRelation("2026-02-01", now)).toBe("tomorrow");
    expect(dayRelation("2026-02-02", now)).toBe("other");
  });
});
