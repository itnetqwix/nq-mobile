import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";

export type AnalyticsLevel = "basic" | "standard" | "advanced" | "full";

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
    topStudents: Array<{ id: string; name: string; avatar: string | null; sessions: number }>;
  } | null;
  suggestions: InsightSuggestion[];
};

export async function fetchTrainerInsights(days: number): Promise<TrainerInsights | null> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const res = await apiClient.get(API_ROUTES.trainer.insights, { params: { days, tz } });
  return (res.data?.data ?? null) as TrainerInsights | null;
}

export const ALL_RANGES = [7, 30, 90, 180, 365] as const;

/** Locker plans in order, with what each adds on the Insights screen (i18n keys under `trainerInsights.ladder`). */
export const PLAN_LADDER: Array<{ level: AnalyticsLevel; plan: string; maxDays: number; adds: string[] }> = [
  { level: "basic", plan: "Free", maxDays: 30, adds: ["snapshot", "tips"] },
  { level: "standard", plan: "Plus", maxDays: 90, adds: ["funnel", "trend"] },
  { level: "advanced", plan: "Pro", maxDays: 180, adds: ["busiest", "topEnthusiasts"] },
  { level: "full", plan: "Max", maxDays: 365, adds: ["yearHistory"] },
];

/** Cheapest plan that unlocks a feature or a history length. */
export function planFor(need: "funnel" | "trend" | "breakdown" | number): string {
  if (need === "funnel" || need === "trend") return "Plus";
  if (need === "breakdown") return "Pro";
  return PLAN_LADDER.find((p) => p.maxDays >= need)?.plan ?? "Max";
}

export const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
export const money = (minor: number) => `$${(minor / 100).toFixed(minor % 100 === 0 ? 0 : 2)}`;
