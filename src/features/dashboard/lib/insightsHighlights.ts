/** Paid-plan figures derived from the insights response, so they work without extra endpoints. */
import { finiteOr0, hourLabel, type TrainerInsights } from "./trainerInsights";

export type PlanRank = 0 | 1 | 2 | 3;

export const planRank = (level: TrainerInsights["plan"]["analyticsLevel"]): PlanRank =>
  (({ basic: 0, standard: 1, advanced: 2, full: 3 }) as const)[level] ?? 0;

/** Counts and amounts from the server, made safe: NaN, Infinity and non-numbers become 0. */
const nums = (list: unknown): number[] => (Array.isArray(list) ? list.map(finiteOr0) : []);
const indexOfMax = (list: number[]) => list.reduce((best, n, i) => (n > list[best] ? i : best), 0);
/** A rate is only a rate between 0 and 1. */
const rate = (n: unknown): number | null => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null);

/** Pro: what a lesson is worth and how reliably it happens. */
export function lessonEconomics(d: TrainerInsights) {
  const earned = finiteOr0(d.earnings?.netMinor ?? d.current.earningsMinor);
  const completed = finiteOr0(d.current.completed);
  return {
    // Refunds can push a range below zero; a lesson is not worth a negative amount, so say nothing.
    perLessonMinor: completed > 0 && earned >= 0 ? Math.round(earned / completed) : null,
    completionRate: rate(d.rates?.completionRate),
    repeatRate: rate(d.rates?.repeatStudentRate),
  };
}

export function busiestTimes(d: TrainerInsights) {
  const b = d.breakdown;
  const byWeekday = nums(b?.byWeekday);
  if (!b || !byWeekday.some((n) => n > 0)) return null;
  const weekday = indexOfMax(byWeekday);
  if (weekday > 6) return null;
  return { weekday, hour: hourLabel(indexOfMax(nums(b.byHour))) };
}

/** Max: where this is heading, over the long view. */
export function outlook(d: TrainerInsights) {
  const earned = finiteOr0(d.earnings?.netMinor ?? d.current.earningsMinor);
  const buckets = (d.trend?.buckets ?? []).map((b) => ({ ...b, earningsMinor: finiteOr0(b.earningsMinor) }));
  const best = buckets.length ? buckets[indexOfMax(buckets.map((b) => b.earningsMinor))] : null;
  const byWeekday = nums(d.breakdown?.byWeekday);
  const quietest = byWeekday.some((n) => n > 0) ? byWeekday.indexOf(Math.min(...byWeekday)) : null;
  const days = finiteOr0(d.days);
  return {
    /** Straight-line pace, not a promise. */
    monthlyPaceMinor: earned > 0 && days > 0 ? Math.round((earned / days) * 30) : null,
    best: best && best.earningsMinor > 0 ? { label: best.label, minor: best.earningsMinor } : null,
    unit: d.trend?.unit ?? "week",
    quietestWeekday: quietest != null && quietest >= 0 && quietest <= 6 ? quietest : null,
  };
}

/** True when the growth outlook has nothing to show yet, so the card can say so instead of printing dashes. */
export function outlookIsEmpty(o: ReturnType<typeof outlook>): boolean {
  return o.monthlyPaceMinor == null && o.best == null && o.quietestWeekday == null;
}

export type ProfileTip = "get_views" | "convert" | "keep_hours";

/** The single most useful thing to do about bookings. */
export function profileTip(d: TrainerInsights): ProfileTip {
  const profileViews = finiteOr0(d.current.profileViews);
  const bookings = finiteOr0(d.current.bookings);
  if (profileViews < 10) return "get_views";
  return bookings / profileViews < 0.08 ? "convert" : "keep_hours";
}
