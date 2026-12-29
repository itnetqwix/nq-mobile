/** Everything below the range control. Data in, taps out, so it can be previewed and tested alone. */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Banner } from "../../../components/ui";
import { PlanWebAction } from "../../plans/components/PlanWebAction";
import { space, typography, useThemeColors } from "../../../theme";
import {
  bandGrid,
  finiteOr0,
  isEmptyWindow,
  money,
  moneyCompact,
  pct,
  replyTime,
  type TrainerInsights,
} from "../lib/trainerInsights";
import {
  anyLockedUnlockable,
  lockedLines,
  planChangeNotice,
  upgradeAvailable,
  upgradeCta,
} from "../lib/insightsPlan";
import { ActionList, type InsightAction } from "./ActionList";
import { BarTrend, TimeGrid } from "./Charts";
import { busiestTimes, lessonEconomics, outlook, outlookIsEmpty, planRank, profileTip } from "../lib/insightsHighlights";
import { GetBookedCard } from "./GetBookedCard";
import { PlanBanner } from "./PlanBanner";
import { EarningsCard } from "./EarningsCard";
import { InsightCard, InsightGroup } from "./InsightCard";
import { PersonRow } from "./PersonRow";
import { StatRows, StatStrip } from "./StatTiles";

export type InsightsTarget =
  | "requests"
  | "payouts"
  | "schedule"
  | "reviews"
  | "sessions"
  | "students"
  | "profile"
  | "packages"
  | "earnings"
  | "plans";

type Props = {
  data: TrainerInsights;
  rangeLabel: string;
  canBuy: boolean;
  /** Android: plan buttons open the signed-in web page. False on iOS. */
  canHandOff: boolean;
  /** `canMentionPlanUpgrade(Platform.OS)`: may the text name the plan that unlocks something? False on iOS. */
  canMentionPlan: boolean;
  nudged: ReadonlySet<string>;
  onOpen: (target: InsightsTarget) => void;
  onNudge: (traineeId: string) => void;
};

export function InsightsBody({ data: d, rangeLabel, canBuy, canHandOff, canMentionPlan, nudged, onOpen, onNudge }: Props) {
  const { t, i18n } = useAppTranslation();
  const c = useThemeColors();
  const tr = (key: string, defaultValue: string, vars?: Record<string, unknown>) =>
    t(`trainerInsights.v2.${key}`, { defaultValue, ...vars }) as string;
  /** Whole-number text for counts: a bad value from the server never prints as NaN. */
  const n0 = (n: unknown) => String(finiteOr0(n));

  const { plan, current: cur, previous: prev } = d;
  const currency = d.currency ?? "USD";
  const earned = d.earnings?.netMinor ?? cur.earningsMinor;
  const rel = d.reliability;
  const students = d.students;
  const isNew = isEmptyWindow(cur) && isEmptyWindow(prev) && !rel?.ratingCount && !d.earnings?.pendingMinor;

  // The app has no package editor yet, so that suggestion would have nowhere to go.
  const actions = (d.actions ?? []).filter((a) => a.target !== "packages");
  const targetById = new Map(actions.map((a) => [a.id, a.target as InsightsTarget]));

  const LOCKED_COPY = {
    trend: tr("lockedTrend", "Earnings and lessons over time"),
    funnel: tr("lockedDemand", "How views turn into bookings"),
    breakdown: tr("lockedTimes", "Your best days and times"),
  } as const;
  // Each locked row names the plan that unlocks it (from the server catalog), or says it is not on this plan.
  const lockedRows = lockedLines(plan, canMentionPlan);
  const moreCta = upgradeCta({ canBuy, canHandOff }, anyLockedUnlockable(lockedRows));

  const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((k) => t(`trainerInsights.weekday.${k}`) as string);

  const rank = planRank(plan.analyticsLevel);
  // Server feature flags win; older servers only send the level, so fall back to the rank.
  const can = (key: "lessonValue" | "topStudents" | "outlook", minRank: number) =>
    plan.features?.[key] ?? rank >= minRank;
  const showOutlook = can("outlook", 3);
  const showLessonValue = can("lessonValue", 2);
  const showTopStudents = can("topStudents", 2);
  // An explicit null `nextPlan` means nothing is left to buy; a missing field is an older server.
  const bannerCta = upgradeCta({ canBuy, canHandOff }, upgradeAvailable(plan.nextPlan, rank < 3));
  const notice = planChangeNotice(plan.change, {
    planLabel: plan.planLabel,
    canBuy,
    canHandOff,
    locale: i18n?.language,
    t: (key, defaultValue, vars) => t(key, { defaultValue, ...vars }) as string,
  });
  const banner = (
    <>
      <PlanBanner
        title={
          plan.planLabel
            ? tr("planTitle", "{{plan}} insights", { plan: plan.planLabel })
            : tr("planTitleNoName", "Your insights")
        }
        detail={[
          tr("planFree", "Last 30 days: earnings, to-dos and your reputation."),
          tr("planPlus", "90 days, with trends and how views become bookings."),
          tr("planPro", "6 months, with lesson value, best times and top enthusiasts."),
          tr("planMax", "12 months, with your growth outlook and every other insight."),
        ][rank]}
        actionLabel={bannerCta === "button" ? tr("upgrade", "Upgrade") : undefined}
        actionA11yLabel={
          plan.nextPlan?.label ? tr("upgradeTo", "Upgrade to {{plan}}", { plan: plan.nextPlan.label }) : undefined
        }
        onAction={bannerCta === "button" ? () => onOpen("plans") : undefined}
      />
      {notice ? (
        <Banner
          tone="warning"
          title={notice.title}
          description={notice.message}
          action={
            notice.action === "plans" ? { label: tr("renew", "Renew"), onPress: () => onOpen("plans") } : undefined
          }
        >
          {notice.action === "web" ? <PlanWebAction target="renew" /> : null}
        </Banner>
      ) : null}
    </>
  );
  const money0 = (n: number | null) => (n == null ? "—" : money(n, currency));
  const share = pct;
  const economics = lessonEconomics(d);
  const busiest = busiestTimes(d);
  const ahead = outlook(d);
  const tip = profileTip(d);

  if (isNew) {
    const steps: Array<InsightAction & { target: InsightsTarget }> = [
      { id: "complete_profile", target: "profile", tone: "grow", title: tr("stepProfile", "1. Finish your profile and set your rate"), button: tr("open", "Open") },
      { id: "add_availability", target: "schedule", tone: "grow", title: tr("stepHours", "2. Add your weekly hours"), button: tr("open", "Open") },
      { id: "set_up_payouts", target: "payouts", tone: "grow", title: tr("stepPayouts", "3. Set up payouts"), button: tr("open", "Open") },
    ];
    return (
      <View style={styles.page}>
      {banner}
      <InsightGroup title={tr("firstBooking", "Get your first booking")}>
        <ActionList actions={steps} onPress={(a) => onOpen(steps.find((s) => s.id === a.id)!.target)} emptyLabel="" />
        <Text style={[typography.bodyMd, { color: c.textMuted }]}>
          {tr("firstBookingHint", "Your earnings, students and ratings show up here after your first lesson.")}
        </Text>
      </InsightGroup>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {banner}
      <EarningsCard
        title={tr("earnedIn", "Earned in the last {{range}}", { range: rangeLabel })}
        amount={money(earned, currency)}
        change={d.change.earningsMinor}
        compareLabel={tr("vsBefore", "vs the {{range}} before", { range: rangeLabel })}
        trend={
          plan.trend && d.trend
            ? {
                values: d.trend.buckets.map((b) => b.earningsMinor),
                labels: d.trend.buckets.map((b) => b.label),
                format: (n) => moneyCompact(n, currency),
              }
            : null
        }
        stats={[
          ...(d.earnings
            ? [
                { label: tr("pending", "Pending"), value: money(d.earnings.pendingMinor, currency) },
                { label: tr("tips", "Tips"), value: money(d.earnings.tipsMinor, currency) },
              ]
            : []),
          { label: tr("lessonsDone", "Lessons"), value: n0(cur.completed) },
        ]}
        actionLabel={tr("viewEarnings", "View earnings")}
        onPress={() => onOpen("earnings")}
      />

      {showOutlook ? (
        <InsightGroup title={tr("outlook", "Growth outlook")}>
          <InsightCard
            title={tr("pace", "Where you are heading")}
            help={tr("paceHelp", "Your average over this range, stretched to 30 days. It is a pace, not a forecast.")}
          >
            {outlookIsEmpty(ahead) ? (
              <Text style={[typography.bodyMd, { color: c.textMuted }]}>
                {tr("noOutlook", "Your pace and best period show up after your first paid lessons in this range.")}
              </Text>
            ) : (
            <StatRows
              stats={[
                { label: tr("monthlyPace", "Monthly pace"), value: money0(ahead.monthlyPaceMinor) },
                {
                  label: ahead.best
                    ? ahead.unit === "month"
                      ? tr("bestMonth", "Best month ({{label}})", { label: ahead.best.label })
                      : tr("bestWeek", "Best week (from {{label}})", { label: ahead.best.label })
                    : tr("bestPeriod", "Best period"),
                  value: money0(ahead.best?.minor ?? null),
                },
                {
                  label: tr("quietDay", "Quietest day to promote"),
                  value: ahead.quietestWeekday == null ? "—" : days[ahead.quietestWeekday] ?? "—",
                },
              ]}
            />
            )}
          </InsightCard>
        </InsightGroup>
      ) : null}

      {d.actions ? (
        <InsightGroup title={tr("todo", "To do")}>
          <ActionList
            actions={actions.map((a) => ({
              id: a.id,
              tone: a.tone,
              title: t(`trainerInsights.v2.action.${a.id}`, { defaultValue: a.title, count: a.count }) as string,
              button: t(`trainerInsights.v2.actionButton.${a.id}`, { defaultValue: a.button }) as string,
            }))}
            onPress={(a) => onOpen(targetById.get(a.id) ?? "sessions")}
            emptyLabel={tr("allDone", "You're all caught up.")}
          />
        </InsightGroup>
      ) : null}

      <InsightGroup title={tr("performance", "Performance")}>
        {!rel ? (
          <InsightCard title={tr("reputation", "Reputation")} actionLabel={tr("seeReviews", "See your reviews")} onAction={() => onOpen("reviews")}>
            <StatRows
              stats={[
                { label: tr("ratingRange", "Rating in this range"), value: cur.avgRating != null ? `★ ${cur.avgRating.toFixed(1)}` : "—" },
                { label: tr("newReviews", "New reviews"), value: n0(cur.ratingCount) },
                { label: tr("lessonsDone", "Lessons"), value: n0(cur.completed) },
              ]}
            />
          </InsightCard>
        ) : null}

        {rel ? (
          <InsightCard
            title={tr("reputation", "Reputation")}
            help={tr("reputationHelp", "Rating is your all-time average. Reply time and no-shows cover the range you picked.")}
            actionLabel={
              rel.unansweredReviews
                ? tr("replyReviews", "Reply to {{count}} reviews", { count: rel.unansweredReviews })
                : tr("seeReviews", "See your reviews")
            }
            onAction={() => onOpen("reviews")}
          >
            <StatRows
              stats={[
                {
                  label: tr("ratingFrom", "Rating, {{count}} reviews", { count: rel.ratingCount }),
                  value: rel.rating != null ? `★ ${rel.rating.toFixed(1)}` : "—",
                },
                { label: tr("replyTime", "Typical reply time"), value: replyTime(rel.replyMinutes) },
                {
                  label: tr("instant", "Instant requests accepted"),
                  // Too few to read as a percentage.
                  value: !rel.instantAsked
                    ? "—"
                    : rel.instantAsked < 5
                      ? `${rel.instantAccepted}/${rel.instantAsked}`
                      : `${Math.round((rel.instantAccepted / rel.instantAsked) * 100)}%`,
                },
                { label: tr("noShows", "Lessons you missed"), value: n0(rel.noShows) },
              ]}
            />
          </InsightCard>
        ) : null}

        {students ? (
          <InsightCard
            title={tr("students", "Your enthusiasts")}
            actionLabel={tr("allStudents", "See all enthusiasts")}
            onAction={() => onOpen("students")}
          >
            <StatStrip
              stats={[
                { label: tr("active", "Active"), value: n0(students.active) },
                { label: tr("new", "New"), value: n0(students.new) },
                { label: tr("repeat", "Came back"), value: n0(students.repeat) },
              ]}
            />
            {students.lapsedCount ? (
              <Text style={[typography.captionStrong, styles.sub, { color: c.textMuted, borderTopColor: c.inputBorder }]}>
                {tr("quietCount", "Quiet for 14+ days: {{count}}", { count: students.lapsedCount })}
              </Text>
            ) : null}
            {students.lapsed.slice(0, 3).map((p) => (
              <PersonRow
                key={p.id}
                name={p.name || tr("someone", "Someone")}
                avatar={p.avatar}
                detail={tr("lastSeen", "Last lesson {{days}} days ago", { days: Math.max(0, Math.round(finiteOr0(p.daysSince))) })}
                button={nudged.has(p.id) ? tr("sent", "Sent") : tr("nudge", "Say hello")}
                done={nudged.has(p.id)}
                onPress={() => onNudge(p.id)}
              />
            ))}
          </InsightCard>
        ) : null}

        {plan.funnel ? (
          <GetBookedCard
            title={tr("booked", "Getting booked")}
            steps={[
              { label: tr("viewsShort", "Viewers"), value: n0(cur.profileViews) },
              { label: tr("bookings", "Bookings"), value: n0(cur.bookings) },
              { label: tr("doneShort", "Completed"), value: n0(cur.completed) },
            ]}
            summary={
              cur.profileViews > 0
                ? tr("conversion", "{{rate}} of people who viewed your profile booked.", {
                    rate: share(Math.min(1, cur.bookings / cur.profileViews)),
                  })
                : tr("noViews", "No profile views in this range yet.")
            }
            demand={
              d.demand
                ? [
                    { label: tr("favorites", "Saved you"), value: n0(d.demand.favorites) },
                    { label: tr("waitlistShort", "Waitlist"), value: n0(d.demand.waitlist) },
                    { label: tr("packageShort", "Package views"), value: n0(d.demand.packageViews) },
                  ]
                : null
            }
            tip={{
              get_views: {
                title: tr("tipViewsTitle", "Get seen by more people"),
                body: tr("tipViewsBody", "Add portfolio clips and share your coach page with past students."),
                button: tr("tipViewsButton", "Complete your profile"),
              },
              convert: {
                title: tr("tipConvertTitle", "Turn viewers into bookings"),
                body: tr("tipConvertBody", "People look but don't book. A short intro video and a clear headline help most."),
                button: tr("tipConvertButton", "Improve your profile"),
              },
              keep_hours: {
                title: tr("tipHoursTitle", "Your profile is working"),
                body: tr("tipHoursBody", "Keep your busiest hours open so interested people can book."),
                button: tr("openSchedule", "Open schedule"),
              },
            }[tip]}
            onPress={() => onOpen(tip === "keep_hours" ? "schedule" : "profile")}
          />
        ) : null}

        {showLessonValue ? (
          <InsightCard title={tr("lessonValue", "What your lessons are worth")}>
            {finiteOr0(cur.completed) > 0 ? (
              <StatStrip
                stats={[
                  { label: tr("perLesson", "Per lesson"), value: money0(economics.perLessonMinor) },
                  { label: tr("completion", "Went ahead"), value: share(economics.completionRate) },
                  { label: tr("repeatRate", "Came back"), value: share(economics.repeatRate) },
                ]}
              />
            ) : (
              <Text style={[typography.bodyMd, { color: c.textMuted }]}>{tr("noLessons", "No lessons in this range yet.")}</Text>
            )}
          </InsightCard>
        ) : null}

        {showTopStudents && d.breakdown ? (
          <InsightCard title={tr("top", "Top enthusiasts")}>
            {d.breakdown.topStudents?.length ? (
              <StatRows
                stats={d.breakdown.topStudents.map((p, i) => ({
                  // Index in the key: two people can share a name, and a nameless row still needs a label.
                  label: p.name || tr("someone", "Someone"),
                  value: tr("lessonCount", "{{count}} lessons", { count: Math.max(0, Math.round(finiteOr0(p.sessions))) }),
                  key: `${p.id ?? i}`,
                }))}
              />
            ) : (
              <Text style={[typography.bodyMd, { color: c.textMuted }]}>{tr("noLessons", "No lessons in this range yet.")}</Text>
            )}
          </InsightCard>
        ) : null}

        {(plan.features?.breakdown ?? rank >= 2) && d.breakdown ? (
          <InsightCard
            title={tr("bestTimes", "When you are booked")}
            actionLabel={tr("openSchedule", "Open schedule")}
            onAction={() => onOpen("schedule")}
          >
            {busiest ? (
              <Text style={[typography.bodySm, { color: c.textSecondary }]}>
                {tr("busiest", "Busiest: {{day}}, around {{hour}}.", { day: days[busiest.weekday], hour: busiest.hour })}
              </Text>
            ) : null}
            {!busiest ? (
              <Text style={[typography.bodyMd, { color: c.textMuted }]}>
                {tr("noTimes", "Your busiest days and times show up after your first lessons in this range.")}
              </Text>
            ) : d.breakdown.byWeekdayHour ? (
              <TimeGrid
                grid={bandGrid(d.breakdown.byWeekdayHour)}
                days={days}
                bands={[tr("morning", "Morning"), tr("noon", "Midday"), tr("evening", "Evening"), tr("night", "Night")]}
              />
            ) : (
              <BarTrend values={d.breakdown.byWeekday} labels={days} format={n0} />
            )}
          </InsightCard>
        ) : null}

        {lockedRows.length ? (
          <InsightCard
            title={
              anyLockedUnlockable(lockedRows)
                ? tr("more", "More with a bigger plan")
                : tr("moreNone", "Not included in your plan")
            }
            actionLabel={moreCta === "button" ? tr("seePlans", "See plans") : undefined}
            onAction={moreCta === "button" ? () => onOpen("plans") : undefined}
          >
            {lockedRows.map((row) => {
              const state = row.requiredPlan
                ? tr("includedIn", "Included in {{plan}}", { plan: row.requiredPlan })
                : row.requiredPlan === null
                  ? tr("notOnPlan", "Not available on your plan")
                  : null;
              return (
                <Text
                  key={row.key}
                  style={[typography.bodyMd, { color: c.textMuted }]}
                  accessible
                  accessibilityLabel={state ? `${LOCKED_COPY[row.key]}. ${state}` : LOCKED_COPY[row.key]}
                >
                  • {LOCKED_COPY[row.key]}
                  {state ? ` · ${state}` : ""}
                </Text>
              );
            })}
            {moreCta === "web" ? <PlanWebAction target="plans" /> : null}
          </InsightCard>
        ) : null}
      </InsightGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.lg },
  sub: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.smd },
});
