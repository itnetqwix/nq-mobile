import { DateTime } from "luxon";

/** Today's calendar day in the given IANA zone (profile tz or device). */
export function resolveCalendarDay(timeZone?: string): number {
  const zone =
    timeZone?.trim() ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    "UTC";
  return DateTime.now().setZone(zone).day;
}
