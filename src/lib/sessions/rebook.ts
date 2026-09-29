const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Same weekday + time as a past lesson, in the first week still ahead of `now`. */
export function sameTimeNextWeekIso(startIso: unknown, now: number = Date.now()): string | null {
  const startMs = typeof startIso === "string" ? Date.parse(startIso) : NaN;
  if (!Number.isFinite(startMs)) return null;
  const weeks = Math.max(1, Math.ceil((now - startMs) / WEEK_MS));
  return new Date(startMs + weeks * WEEK_MS).toISOString();
}
