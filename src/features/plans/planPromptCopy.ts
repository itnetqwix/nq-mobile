import type { StorageContinuePrompt } from "../home/api/homeApi";

type T = (key: string, options?: Record<string, unknown>) => string;

/**
 * The server writes the "time left" wording once (email, push and this sheet), so the app renders
 * it instead of recomputing from `daysLeft` or the date. `daysLeft` and the phrase can legitimately
 * differ near the end (e.g. 0.5 days is "today"). Known shapes are translated; anything else is
 * shown as written.
 */
export function whenText(phrase: string | null | undefined, date: string, t: T): string {
  const p = (phrase ?? "").trim();
  if (!p) return date ? t("plans.continue.when.onDate", { date }) : t("plans.continue.when.soon");
  if (p === "today") return t("plans.continue.when.today");
  if (p === "tomorrow") return t("plans.continue.when.tomorrow");
  if (p === "soon") return t("plans.continue.when.soon");
  const m = /^in (\d+) days?$/.exec(p);
  if (m) return t("plans.continue.when.inDays", { days: Number(m[1]) });
  return p;
}

/** UTC calendar day: the same date the emails print, whatever the device time zone. */
export function formatPlanDate(iso: string | null | undefined, locale?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString(locale, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

type PromptId = Pick<StorageContinuePrompt, "kind" | "periodKey">;

/** After coming back from the web: same prompt means the payment has not landed in our data yet. */
export function promptUnchanged(before: PromptId, after: PromptId | null | undefined): boolean {
  return !!after && after.kind === before.kind && after.periodKey === before.periodKey;
}
