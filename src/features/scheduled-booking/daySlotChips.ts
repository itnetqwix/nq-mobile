import { DateTime } from "luxon";
import type { DaySlotChip, DaySlotStatus } from "./scheduledBookingApi";
import { parseSlotTimeOnDate } from "./timeSlotUtils";

/** Non-bookable chip kinds returned by check-slot `daySlots`. */
export type OccupiedSlotKind = Exclude<DaySlotStatus, "available">;

export type OccupiedSlotChip = {
  kind: OccupiedSlotKind;
  dt: DateTime;
};

const OCCUPIED_KINDS: OccupiedSlotKind[] = [
  "booked",
  "past",
  "held",
  "buffer",
  "yours",
];

/** Merge daySlots into occupied chips, skipping past times, open candidates and duplicates. */
export function buildOccupiedSlotChips(
  rows: DaySlotChip[],
  bookedDateIso: string,
  traineeTz: string,
  openStartMillis: Iterable<number>
): OccupiedSlotChip[] {
  const taken = new Set(
    [...openStartMillis].filter((n) => Number.isFinite(n))
  );
  const chips: OccupiedSlotChip[] = [];

  for (const row of rows) {
    // Times that have gone are not shown: they pushed the first bookable one far down.
    if (row.status === "available" || row.status === "past") continue;
    if (!OCCUPIED_KINDS.includes(row.status as OccupiedSlotKind)) continue;
    const dt = parseSlotTimeOnDate(bookedDateIso, row.start, traineeTz);
    if (!dt?.isValid) continue;
    const ms = dt.toMillis();
    if (!Number.isFinite(ms) || taken.has(ms)) continue;
    chips.push({ kind: row.status as OccupiedSlotKind, dt });
    taken.add(ms);
  }

  return chips.sort((a, b) => a.dt.toMillis() - b.dt.toMillis());
}

export function countOpenDaySlots(rows: DaySlotChip[]): number {
  return rows.filter((s) => s.status === "available").length;
}

/** ponytail: self-check — occupied kinds stay aligned with API DaySlotStatus */
if (process.env.NODE_ENV !== "production") {
  const kinds: DaySlotStatus[] = [
    "available",
    "booked",
    "past",
    "held",
    "buffer",
    "yours",
  ];
  for (const k of OCCUPIED_KINDS) {
    if (!kinds.includes(k)) {
      throw new Error(`daySlotChips: missing occupied kind ${k}`);
    }
  }
}
