import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import type { PlanChange } from "./insightsPlan";

export type AnalyticsLevel = "basic" | "standard" | "advanced" | "full";

export type InsightFeatureKey =
  | "trend"
  | "funnel"
  | "fullLapsedList"
  | "earningsSeries"
  | "breakdown"
  | "lessonValue"
  | "topStudents"
  | "csv"
  | "outlook";

type WindowStats = {
  profileViews: number;
  checkoutStarts: number;
  bookings: number;
  completed: number;
  cancelled: number;
  earningsMinor: number;
  avgRating: number | null;
  ratingCount: number;
  students: number;
};

export type InsightSuggestion = {
  id: string;
  tone: "tip" | "warning" | "praise" | "upgrade";
  title: string;
  body: string;
  action: "profile" | "schedule" | "packages" | "reviews" | "plans";
};

/** Mirrors `GET /trainer/insights` (backend `trainerInsightsService.ts`). */
export type TrainerInsights = {
  days: number;
  plan: {
    analyticsLevel: AnalyticsLevel;
    maxDays: number;
    funnel: boolean;
    trend: boolean;
    breakdown: boolean;
    ranges: number[];
    /* Newer server fields; optional so an older API still works. */
    planLabel?: string;
    planId?: string;
    features?: Partial<Record<InsightFeatureKey, boolean>>;
    /** `requiredPlan` is null when no plan in the catalog unlocks the feature: show no upgrade button. */
    lockedFeatures?: Array<{ key: string; requiredPlan: string | null; requiredPlanId: string | null }>;
    /** Null when there is no higher plan to offer. */
    nextPlan?: { label: string; planId: string } | null;
    /** A pending or recent plan change (cancelled, scheduled downgrade, lapsed). */
    change?: PlanChange | null;
  };
  current: WindowStats;
  previous: WindowStats;
  rates: {
    viewToBooking: number | null;
    checkoutToBooking: number | null;
    completionRate: number | null;
    repeatStudentRate: number | null;
  };
  change: { profileViews: number | null; bookings: number | null; earningsMinor: number | null };
  trend: {
    unit: "week" | "month";
    buckets: Array<{ key: string; label: string; bookings: number; completed: number; earningsMinor: number }>;
  } | null;
  breakdown: {
    byWeekday: number[];
    byHour: number[];
    byWeekdayHour?: number[][];
    topStudents: Array<{ id: string; name: string; avatar: string | null; sessions: number }>;
  } | null;
  suggestions: InsightSuggestion[];
  /* Newer server fields. Optional so the screen still works against an older API. */
  currency?: string;
  earnings?: { netMinor: number; previousNetMinor: number; tipsMinor: number; pendingMinor: number; currency: string };
  actions?: Array<{ id: string; count: number; target: string; tone: "urgent" | "grow"; title: string; button: string }> | null;
  reliability?: {
    rating: number | null;
    ratingCount: number;
    unansweredReviews: number;
    noShows: number;
    overdueGamePlans: number;
    instantAsked: number;
    instantAccepted: number;
    replyMinutes: number | null;
  } | null;
  students?: {
    active: number;
    new: number;
    repeat: number;
    lapsedCount: number;
    lapsed: Array<{ id: string; name: string; avatar: string | null; daysSince: number; sessions: number }>;
  } | null;
  demand?: { favorites: number; waitlist: number; packageViews: number } | null;
};

export async function fetchTrainerInsights(days: number): Promise<TrainerInsights | null> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const res = await apiClient.get(API_ROUTES.trainer.insights, { params: { days, tz } });
  return (res.data?.data ?? null) as TrainerInsights | null;
}

export const ALL_RANGES = [7, 30, 90, 180, 365] as const;

/** Finite number or 0, so a bad value from the server never prints as NaN. */
export const finiteOr0 = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);

/** Bar height as a percentage of the tallest bar; negative, missing or NaN values draw no bar. */
export function barPct(value: unknown, max: number): number {
  const v = finiteOr0(value);
  if (v <= 0 || !(max > 0)) return 0;
  return Math.min(100, Math.max(4, (v / max) * 100));
}

/** Share as a whole percent, clamped to 0-100; "—" when there is nothing to show. */
export const pct = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
/** `$120`, `$120.50`, `-$40`, `₹120`: whole amounts drop the decimals; NaN or Infinity read as zero. */
export const money = (minorRaw: number, currency = "USD") => {
  const minor = finiteOr0(minorRaw);
  const digits = minor % 100 === 0 ? 0 : 2;
  const amount = (Math.abs(minor) / 100).toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const code = (currency || "USD").toUpperCase();
  const symbol = ({ USD: "$", EUR: "€", GBP: "£", INR: "₹" } as Record<string, string>)[code];
  const sign = minor < 0 ? "-" : "";
  return symbol ? `${sign}${symbol}${amount}` : `${sign}${code} ${amount}`;
};

export type DeltaKind = "up" | "down" | "flat" | "none";

/** Direction of a relative change; `none` means there is nothing to compare against. */
export function deltaKind(v: number | null | undefined): DeltaKind {
  if (v == null || !Number.isFinite(v)) return "none";
  if (Math.round(v * 100) === 0) return "flat";
  return v > 0 ? "up" : "down";
}

/** Relative change vs the previous window (null when the previous window was empty but this one isn't). */
export function relChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

/** Compact money for chart labels: $950, $1.2k, $12k, -$40. */
export function moneyCompact(minorRaw: number, currency = "USD"): string {
  const minor = finiteOr0(minorRaw);
  const units = Math.abs(minor) / 100;
  const sign = minor < 0 && Math.round(units) > 0 ? "-" : "";
  const symbol = money(0, currency).replace(/0$/, "");
  if (units < 1000) return `${sign}${symbol}${Math.round(units)}`;
  const k = units / 1000;
  return `${sign}${symbol}${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

/** Time-of-day bands for the phone heat grid: morning, afternoon, evening, night. */
export function bandGrid(byWeekdayHour: number[][]): number[][] {
  const band = (h: number) => (h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3);
  return (byWeekdayHour ?? []).map((hours) => {
    const out = [0, 0, 0, 0];
    (hours ?? []).forEach((n, h) => (out[band(h)] += Math.max(0, finiteOr0(n))));
    return out;
  });
}

export function replyTime(minutes: number | null): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return "—";
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} d`;
}

/** Hour of day in the device's locale (e.g. "3 PM" or "15"). */
export function hourLabel(h: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric" }).format(new Date(2000, 0, 1, h));
  } catch {
    return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  }
}

/** True when the trainer has no activity at all in the window. */
export function isEmptyWindow(w: {
  profileViews: number;
  checkoutStarts: number;
  bookings: number;
  completed: number;
  cancelled: number;
  earningsMinor: number;
  ratingCount: number;
}): boolean {
  return (
    [w.profileViews, w.checkoutStarts, w.bookings, w.completed, w.cancelled, w.earningsMinor, w.ratingCount].every(
      (n) => finiteOr0(n) === 0
    )
  );
}
