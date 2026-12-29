/**
 * Pure plan logic shared by Insights, the earnings card and the plan comparison.
 *
 * Plan names, levels and which plan unlocks what come from the server catalog: admins can
 * rename plans or move analytics levels, so never write "Free/Plus/Pro/Max" into copy built
 * from server data. No React or network imports here, so everything is unit-testable.
 */
import { AccountType } from "../../../constants/accountType";
import type { StoragePlanInfo } from "../../home/api/homeApi";

/* ───────────────────────── plan change notice ───────────────────────── */

export type PlanChange =
  | { kind: "ends"; on: string; toPlanId?: string; toLabel?: string }
  | { kind: "downgrade"; on: string; toPlanId?: string; toLabel?: string }
  | { kind: "ended"; on: string; fromPlanId?: string; fromLabel?: string };

type Vars = Record<string, unknown>;
/** `(key, English default, vars) => text`. */
export type NoticeTranslate = (key: string, defaultValue: string, vars?: Vars) => string;

/** Fills `{{name}}` slots; used when no i18n function is passed (tests, fallbacks). */
export function interpolate(template: string, vars: Vars = {}): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (vars[k] == null ? "" : String(vars[k])));
}

const defaultTranslate: NoticeTranslate = (_key, def, vars) => interpolate(def, vars);

/** Locale-aware long date, or null when the value is missing or not a date. */
export function formatPlanDate(iso: unknown, locale?: string): string | null {
  if (typeof iso !== "string" && typeof iso !== "number" && !(iso instanceof Date)) return null;
  const d = new Date(iso as string);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale || undefined, { year: "numeric", month: "long", day: "numeric" }).format(d);
  } catch {
    return d.toDateString();
  }
}

export type PlanChangeNotice = {
  kind: PlanChange["kind"];
  title: string;
  message: string;
  /** `plans`: open the in-app plans screen. `web`: open the web renew page (Android). null: information only (iOS). */
  action: "plans" | "web" | null;
};

export type PlanChangeCtx = {
  /** Current plan label from the server. */
  planLabel?: string | null;
  canBuy: boolean;
  /** `canHandOffPlanToWeb(Platform.OS)`: false on iOS, where nothing may point to a purchase. */
  canHandOff: boolean;
  locale?: string;
  t?: NoticeTranslate;
};

/** Banner copy for a pending or recent plan change, or null when there is nothing to say. */
export function planChangeNotice(change: PlanChange | null | undefined, ctx: PlanChangeCtx): PlanChangeNotice | null {
  if (!change || typeof change !== "object") return null;
  const date = formatPlanDate(change.on, ctx.locale);
  // A notice about "ends on <nothing>" is worse than no notice.
  if (!date) return null;
  const t = ctx.t ?? defaultTranslate;
  switch (change.kind) {
    case "ends": {
      const plan = ctx.planLabel || t("trainerInsights.v2.changeThisPlan", "current");
      const to = change.toLabel || t("trainerInsights.v2.changeFreeFallback", "Free");
      return {
        kind: "ends",
        title: t("trainerInsights.v2.changeEndsTitle", "Your plan is ending"),
        message: t(
          "trainerInsights.v2.changeEnds",
          "Your {{plan}} plan ends on {{date}}. After that you'll have {{to}} insights (shorter history).",
          { plan, date, to }
        ),
        action: null,
      };
    }
    case "downgrade": {
      const to = change.toLabel || t("trainerInsights.v2.changeLowerFallback", "a lower plan");
      return {
        kind: "downgrade",
        title: t("trainerInsights.v2.changeDowngradeTitle", "Your plan is changing"),
        message: t("trainerInsights.v2.changeDowngrade", "Your plan moves to {{to}} on {{date}}. Some insights will lock then.", {
          to,
          date,
        }),
        action: null,
      };
    }
    case "ended": {
      const from = change.fromLabel || t("trainerInsights.v2.changePaidFallback", "paid");
      if (!ctx.canBuy && !ctx.canHandOff) {
        // No way to renew from here: state the fact, no "renew" call (Apple 3.1.1).
        return {
          kind: "ended",
          title: t("plans.insightsEnded.title", "Your plan has ended"),
          message: t(
            "plans.insightsEnded.body",
            "Your {{plan}} plan ended on {{date}}. Your insights now match your current plan.",
            { plan: from, date }
          ),
          action: null,
        };
      }
      return {
        kind: "ended",
        title: t("trainerInsights.v2.changeEndedTitle", "Your plan ended"),
        message: t(
          "trainerInsights.v2.changeEnded",
          "Your {{from}} plan ended on {{date}}. Renew to get your full history and insights back.",
          { from, date }
        ),
        action: ctx.canBuy ? "plans" : "web",
      };
    }
    default:
      return null;
  }
}

/* ───────────────────────── error classification ───────────────────────── */

export type ErrorBody = {
  code?: string;
  error?: string;
  requiredPlan?: string | null;
  requiredPlanId?: string | null;
};

/** Accepts an object body or a JSON string (e.g. the file `downloadAsync` saves for an HTTP error). */
export function parseErrorBody(body: unknown): ErrorBody | null {
  if (typeof body === "string") {
    const text = body.trim();
    if (!text.startsWith("{")) return null;
    try {
      return parseErrorBody(JSON.parse(text));
    } catch {
      return null;
    }
  }
  if (body && typeof body === "object" && !Array.isArray(body)) return body as ErrorBody;
  return null;
}

/** Finds the API error body in an axios error, a `{ status, body }` download result, or a bare body. */
function bodyOf(err: unknown): ErrorBody | null {
  const e = err as { response?: { data?: unknown }; body?: unknown; data?: unknown } | null | undefined;
  if (!e || typeof e !== "object") return parseErrorBody(err);
  return parseErrorBody(e.response?.data) ?? parseErrorBody(e.body) ?? parseErrorBody(e.data) ?? parseErrorBody(err);
}

/** HTTP 503 `PLAN_LOOKUP_FAILED`: the server could not tell which plan this is. Never treat it as Free. */
export function isPlanLookupFailed(err: unknown): boolean {
  return bodyOf(err)?.code === "PLAN_LOOKUP_FAILED";
}

/** `{ requiredPlan }` (null when no plan unlocks it) for a 403 `PLAN_REQUIRED`; null for any other error. */
export function planRequiredInfo(err: unknown): { requiredPlan: string | null } | null {
  const body = bodyOf(err);
  if (body?.code !== "PLAN_REQUIRED") return null;
  const plan = typeof body.requiredPlan === "string" ? body.requiredPlan.trim() : "";
  return { requiredPlan: plan || null };
}

export type InsightsErrorKind = "plan_lookup" | "plan_required" | "wrong_account" | "other";

/** What went wrong with an Insights/earnings request, so each case gets its own state. */
export function insightsErrorKind(err: unknown): InsightsErrorKind {
  if (isPlanLookupFailed(err)) return "plan_lookup";
  if (planRequiredInfo(err)) return "plan_required";
  const status = (err as { response?: { status?: number } } | null)?.response?.status;
  const body = bodyOf(err);
  // The trainer-only middleware sends a bare 403 with a message, no code.
  if (body?.code === "ERR_WRONG_ACCOUNT_TYPE" || (status === 403 && !body?.code)) return "wrong_account";
  return "other";
}

/** Insights are for expert accounts. A not-yet-known account type (still loading) is not "wrong". */
export function isWrongAccountType(accountType: string | null | undefined): boolean {
  return !!accountType && accountType !== AccountType.TRAINER;
}

/** True when a React Query retry would be pointless (the answer will not change by asking again). */
export function isFinalPlanError(err: unknown): boolean {
  const k = insightsErrorKind(err);
  return k === "plan_required" || k === "wrong_account";
}

/** A CSV that is only a header line (or nothing) has no earnings to share. */
export function csvHasRows(text: string | null | undefined): boolean {
  if (!text) return false;
  return text.split(/\r?\n/).filter((l) => l.trim().length > 0).length > 1;
}

/* ───────────────────────── upgrade decisions ───────────────────────── */

/** Who unlocks a thing: a named plan, no plan at all, or not known (older server / catalog not loaded). */
export type PlanTarget = { state: "plan"; label: string } | { state: "none" } | { state: "unknown" };

/**
 * What may be said about `target`. Where nothing may point to a bigger plan (`canMentionPlanUpgrade`
 * is false: iOS store builds) the thing is just not on your plan, with no plan named.
 */
export function shownTarget(target: PlanTarget, canMentionPlan: boolean): PlanTarget {
  return canMentionPlan ? target : { state: "none" };
}

export type UpgradeCta = "button" | "web" | "none";

/**
 * `available` is whether any plan unlocks the thing: `null` = no plan does, `undefined` = unknown
 * (older server), a string/object = a plan does. Only an explicit null removes the call to action.
 */
export function upgradeAvailable(target: unknown, fallback: boolean): boolean {
  if (target === undefined) return fallback;
  return target !== null;
}

/**
 * `button` opens the in-app plans screen, `web` opens the web plans page (`PlanWebAction`, Android),
 * `none` shows nothing. iOS store builds always get `none`: no mention of the website (Apple 3.1.1).
 */
export function upgradeCta(env: { canBuy: boolean; canHandOff: boolean }, available: boolean): UpgradeCta {
  if (!available) return "none";
  if (env.canBuy) return "button";
  return env.canHandOff ? "web" : "none";
}

type CatalogPlan = StoragePlanInfo["plans"][number];

const analyticsPlans = (plans: ReadonlyArray<CatalogPlan> | null | undefined) =>
  (plans ?? []).filter((p) => p && p.analytics && p.analytics.features);

/** Cheapest plan (catalog order) that keeps `days` of history. */
export function planTargetForRange(days: number, plans: ReadonlyArray<CatalogPlan> | null | undefined): PlanTarget {
  const list = analyticsPlans(plans);
  if (!list.length) return { state: "unknown" };
  const hit = list.find((p) => (p.analytics?.historyDays ?? 0) >= days);
  return hit ? { state: "plan", label: hit.label } : { state: "none" };
}

/** Cheapest plan (catalog order) that includes an analytics feature. */
export function planTargetForFeature(
  feature: keyof NonNullable<NonNullable<CatalogPlan["analytics"]>["features"]>,
  plans: ReadonlyArray<CatalogPlan> | null | undefined
): PlanTarget {
  const list = analyticsPlans(plans);
  if (!list.length) return { state: "unknown" };
  const hit = list.find((p) => p.analytics?.features?.[feature]);
  return hit ? { state: "plan", label: hit.label } : { state: "none" };
}

export type LockedLine = { key: "trend" | "funnel" | "breakdown"; requiredPlan: string | null | undefined };

/**
 * Locked Insights sections with the plan that unlocks each: a label, `null` when no plan does,
 * `undefined` when an older server did not say. Without `canMentionPlan` (see `shownTarget`) always `null`.
 */
export function lockedLines(
  plan: {
    trend?: boolean;
    funnel?: boolean;
    breakdown?: boolean;
    lockedFeatures?: Array<{ key: string; requiredPlan: string | null }> | null;
  },
  canMentionPlan = true
): LockedLine[] {
  const out: LockedLine[] = [];
  for (const key of ["trend", "funnel", "breakdown"] as const) {
    if (plan[key]) continue;
    const entry = plan.lockedFeatures?.find((f) => f.key === key);
    out.push({ key, requiredPlan: canMentionPlan ? entry?.requiredPlan : null });
  }
  return out;
}

/** True when at least one locked line can be unlocked by some plan (unknown counts as yes). */
export function anyLockedUnlockable(lines: LockedLine[]): boolean {
  return lines.some((l) => l.requiredPlan !== null);
}

/* ───────────────────────── range safety ───────────────────────── */

/**
 * Picks a selectable range. After a downgrade or expiry the remembered selection (say 365) may be
 * longer than the plan allows; invalid input (NaN, 0, negative, undefined) falls back to `preferred`.
 * Never returns a value outside `allowed` unless `allowed` is empty.
 */
export function clampRange(requested: unknown, allowed: ReadonlyArray<number> | null | undefined, preferred = 30): number {
  const ranges = (allowed ?? [])
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice()
    .sort((a, b) => a - b);
  const want = typeof requested === "number" && Number.isFinite(requested) && requested > 0 ? requested : preferred;
  if (!ranges.length) return want;
  if (ranges.includes(want)) return want;
  const below = ranges.filter((n) => n <= want);
  return below.length ? below[below.length - 1] : ranges[0];
}

/** Which pill to highlight: always the range of the data on screen, never an unfinished selection. */
export function shownRange(
  data: { days: number; plan: { ranges: number[] } } | null | undefined,
  selected: number
): number {
  if (!data) return selected;
  return clampRange(data.days, data.plan?.ranges);
}
