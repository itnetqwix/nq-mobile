/** Paid-plan figures derived from the insights response, so they work without extra endpoints. */
import { hourLabel, type TrainerInsights } from "./trainerInsights";

export type PlanRank = 0 | 1 | 2 | 3;

export const planRank = (level: TrainerInsights["plan"]["analyticsLevel"]): PlanRank =>
  (({ basic: 0, standard: 1, advanced: 2, full: 3 }) as const)[level] ?? 0;

const indexOfMax = (list: number[]) => list.reduce((best, n, i) => (n > list[best] ? i : best), 0);

/** Pro: what a lesson is worth and how reliably it happens. */
export function lessonEconomics(d: TrainerInsights) {
  const earned = d.earnings?.netMinor ?? d.current.earningsMinor;
  return {
    perLessonMinor: d.current.completed ? Math.round(earned / d.current.completed) : null,
    completionRate: d.rates.completionRate ?? null,
    repeatRate: d.rates.repeatStudentRate ?? null,
  };
}

export function busiestTimes(d: TrainerInsights) {
  const b = d.breakdown;
  if (!b || !b.byWeekday.some((n) => n > 0)) return null;
  return { weekday: indexOfMax(b.byWeekday), hour: hourLabel(indexOfMax(b.byHour)) };
}

/** Max: where this is heading, over the long view. */
export function outlook(d: TrainerInsights) {
  const earned = d.earnings?.netMinor ?? d.current.earningsMinor;
  const buckets = d.trend?.buckets ?? [];
  const best = buckets.length ? buckets[indexOfMax(buckets.map((b) => b.earningsMinor))] : null;
  const byWeekday = d.breakdown?.byWeekday ?? [];
  const quietest = byWeekday.some((n) => n > 0) ? byWeekday.indexOf(Math.min(...byWeekday)) : null;
  return {
    /** Straight-line pace, not a promise. */
    monthlyPaceMinor: earned > 0 && d.days ? Math.round((earned / d.days) * 30) : null,
    best: best && best.earningsMinor > 0 ? { label: best.label, minor: best.earningsMinor } : null,
    unit: d.trend?.unit ?? "week",
    quietestWeekday: quietest,
  };
}

export type ProfileTip = "get_views" | "convert" | "keep_hours";

/** The single most useful thing to do about bookings. */
export function profileTip(d: TrainerInsights): ProfileTip {
  const { profileViews, bookings } = d.current;
  if (profileViews < 10) return "get_views";
  return bookings / profileViews < 0.08 ? "convert" : "keep_hours";
}
