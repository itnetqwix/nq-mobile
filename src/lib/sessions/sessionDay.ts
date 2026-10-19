import { getSessionStart } from "./sessionUtils";

const pad = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DD` in the device's local time zone (matches the calendar cell keys). */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local-day key for a session's start, or null when it has no usable start. */
export function sessionDayKey(session: unknown): string | null {
  const start = getSessionStart(session);
  return start && Number.isFinite(start.getTime()) ? localDayKey(start) : null;
}

/**
 * Stored calendar preference: "1" collapsed, "0" expanded.
 * Anything else (first run, corrupted) falls back to expanded.
 */
export function parseCalendarCollapsed(stored: string | null | undefined): boolean {
  return stored === "1";
}

export type SessionDayGroup<T> = { dayKey: string | null; sessions: T[] };

/**
 * Groups consecutive sessions that fall on the same local day, keeping the
 * incoming order (the API already sorts per tab). Sessions without a usable
 * start form their own `null` group so they are never dropped.
 */
export function groupSessionsByDay<T>(sessions: readonly T[]): SessionDayGroup<T>[] {
  const groups: SessionDayGroup<T>[] = [];
  for (const session of sessions) {
    const dayKey = sessionDayKey(session);
    const last = groups[groups.length - 1];
    if (last && last.dayKey === dayKey) last.sessions.push(session);
    else groups.push({ dayKey, sessions: [session] });
  }
  return groups;
}

/** "today" | "tomorrow" | "other" relative to `now` (local days). */
export function dayRelation(dayKey: string, now: Date = new Date()): "today" | "tomorrow" | "other" {
  const today = localDayKey(now);
  if (dayKey === today) return "today";
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return dayKey === localDayKey(tomorrow) ? "tomorrow" : "other";
}
