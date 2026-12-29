import type { StoragePlanInfo } from "../../../home/api/homeApi";

type Plan = StoragePlanInfo["plans"][number];

/** One cell of the analytics matrix: text, included/not included, or null (no data for this plan). */
export type AnalyticsCell = string | boolean | null;

/** Analytics rows: id, English label, and how to read the cell for one plan. A plan without `analytics` reads as null. */
export const FEATURE_ROWS: Array<{ id: string; label: string; cell: (p: Plan, days: (n: number) => string) => AnalyticsCell }> = [
  { id: "history", label: "Insights history", cell: (p, days) => (p.analytics?.historyDays ? days(p.analytics.historyDays) : null) },
  { id: "trend", label: "Trends over time", cell: (p) => (p.analytics?.features ? !!p.analytics.features.trend : null) },
  { id: "funnel", label: "View-to-booking funnel", cell: (p) => (p.analytics?.features ? !!p.analytics.features.funnel : null) },
  { id: "breakdown", label: "Busiest days and times", cell: (p) => (p.analytics?.features ? !!p.analytics.features.breakdown : null) },
  { id: "lessonValue", label: "What your lessons are worth", cell: (p) => (p.analytics?.features ? !!p.analytics.features.lessonValue : null) },
  { id: "topStudents", label: "Top enthusiasts", cell: (p) => (p.analytics?.features ? !!p.analytics.features.topStudents : null) },
  { id: "earningsSeries", label: "Earnings charts", cell: (p) => (p.analytics?.features ? !!p.analytics.features.earningsSeries : null) },
  { id: "csv", label: "CSV export", cell: (p) => (p.analytics?.features ? !!p.analytics.features.csv : null) },
  { id: "outlook", label: "Growth outlook", cell: (p) => (p.analytics?.features ? !!p.analytics.features.outlook : null) },
];

/** Column heading from the live catalog; falls back to the id if an admin left the label empty. */
export const planColumnLabel = (p: Pick<Plan, "label" | "id">): string => (p.label || "").trim() || String(p.id);

/** True when at least one plan carries analytics data worth a table. */
export const hasAnalyticsMatrix = (plans: ReadonlyArray<Plan>, isTrainer: boolean | undefined): boolean =>
  !!isTrainer && plans.some((p) => !!p.analytics?.features);
