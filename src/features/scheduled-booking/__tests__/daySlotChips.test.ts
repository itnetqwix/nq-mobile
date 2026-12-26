import { DateTime } from "luxon";
import { buildOccupiedSlotChips, countOpenDaySlots } from "../daySlotChips";
import type { DaySlotChip } from "../scheduledBookingApi";

const tz = "America/New_York";
const date = "2026-12-15";

describe("daySlotChips", () => {
  it("buildOccupiedSlotChips maps the taken statuses and leaves out past times", () => {
    const rows: DaySlotChip[] = [
      { start: "2:00 PM", end: "2:15 PM", status: "booked" },
      { start: "3:00 PM", end: "3:15 PM", status: "yours" },
      { start: "4:00 PM", end: "4:15 PM", status: "held" },
      { start: "5:00 PM", end: "5:15 PM", status: "buffer" },
      { start: "6:00 PM", end: "6:15 PM", status: "past" },
      { start: "7:00 PM", end: "7:15 PM", status: "available" },
    ];
    const open = [
      DateTime.fromISO(`${date}T19:00:00`, { zone: tz }).toMillis(),
    ];
    const chips = buildOccupiedSlotChips(rows, date, tz, open);
    expect(chips.map((c) => c.kind).sort()).toEqual(
      ["booked", "buffer", "held", "yours"].sort()
    );
  });

  it("countOpenDaySlots counts available rows only", () => {
    const rows: DaySlotChip[] = [
      { start: "1:00 PM", end: "1:15 PM", status: "available" },
      { start: "2:00 PM", end: "2:15 PM", status: "booked" },
    ];
    expect(countOpenDaySlots(rows)).toBe(1);
  });
});
