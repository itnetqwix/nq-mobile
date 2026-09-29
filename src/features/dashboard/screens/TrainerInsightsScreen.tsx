import React, { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  Avatar,
  Banner,
  Button,
  Card,
  Header,
  Icon,
  Pill,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  Skeleton,
  type IconName,
} from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import type { HomeStackParamList } from "../../../navigation/types";
import { radii, space, typography, useThemeColors, useThemedStyles, type AppColors } from "../../../theme";
import {
  ALL_RANGES,
  PLAN_LADDER,
  fetchTrainerInsights,
  money,
  pct,
  planFor,
  type InsightSuggestion,
  type TrainerInsights,
} from "../lib/trainerInsights";

type Nav = NativeStackNavigationProp<HomeStackParamList>;

const RANGE_KEY: Record<number, string> = { 7: "7D", 30: "30D", 90: "90D", 180: "6M", 365: "1Y" };
const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function hourLabel(h: number): string {
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

function toneStyle(tone: InsightSuggestion["tone"], c: AppColors): { bg: string; fg: string; icon: IconName } {
  switch (tone) {
    case "warning":
      return { bg: c.warningSubtle, fg: c.warningText, icon: "warning-outline" };
    case "praise":
      return { bg: c.successSubtle, fg: c.successText, icon: "star-outline" };
    case "upgrade":
      return { bg: c.brandSubtle, fg: c.brand, icon: "sparkles-outline" };
    default:
      return { bg: c.infoSubtle, fg: c.infoText, icon: "bulb-outline" };
  }
}

function DeltaText({ value, onBrand }: { value: number | null; onBrand?: boolean }) {
  const c = useThemeColors();
  if (value == null || value === 0) return null;
  const up = value > 0;
  const color = onBrand ? c.brandTextOn : up ? c.success : c.danger;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Icon name="trending-up" size={12} color={color} style={up ? undefined : { transform: [{ scaleY: -1 }] }} />
      <Text style={[typography.caption, { color, fontWeight: "700" }]}>{Math.abs(Math.round(value * 100))}%</Text>
    </View>
  );
}

function Bars({ values, labels, format }: { values: number[]; labels: string[]; format?: (n: number) => string }) {
  const s = useStyles();
  const c = useThemeColors();
  const max = Math.max(1, ...values);
  return (
    <View style={s.bars}>
      {values.map((v, i) => (
        <View key={`${labels[i]}-${i}`} style={s.barCol}>
          <Text style={s.barValue} numberOfLines={1}>{v > 0 ? (format ? format(v) : v) : ""}</Text>
          <View style={s.barTrack}>
            <View style={{ height: `${Math.max(3, (v / max) * 100)}%`, backgroundColor: v > 0 ? c.brand : c.border, borderRadius: 4 }} />
          </View>
          <Text style={s.barLabel} numberOfLines={1}>{labels[i]}</Text>
        </View>
      ))}
    </View>
  );
}

function LockedCard({ title, plan, body, onSeePlans }: { title: string; plan: string; body: string; onSeePlans: () => void }) {
  const s = useStyles();
  const c = useThemeColors();
  const { t } = useAppTranslation();
  return (
    <Card variant="outlined" style={s.lockedCard}>
      <View style={s.lockedIcon}>
        <Icon name="lock-closed-outline" size={18} color={c.brand} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.muted}>{body}</Text>
        <Pressable onPress={onSeePlans} hitSlop={12} accessibilityRole="link" style={s.inlineLink}>
          <Text style={s.linkText}>{t("trainerInsights.unlockWith", { defaultValue: "Unlock with {{plan}}", plan })}</Text>
          <Icon name="chevron-forward" size={14} color={c.brand} />
        </Pressable>
      </View>
    </Card>
  );
}

function LoadingState() {
  const s = useStyles();
  return (
    <View style={s.content}>
      <Skeleton height={36} radius={radii.pill} />
      <Skeleton height={180} radius={radii.lg} />
      <Skeleton height={96} radius={radii.lg} />
      <Skeleton height={220} radius={radii.lg} />
    </View>
  );
}

/** Trainer Insights: how enthusiasts find, book and return — gated by the locker plan's analyticsLevel. */
export function TrainerInsightsScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const s = useStyles();
  const [days, setDays] = useState(30);
  const [lockedHint, setLockedHint] = useState<number | null>(null);
  const [trendMetric, setTrendMetric] = useState<"bookings" | "earnings">("bookings");

  const q = useQuery({
    queryKey: [...queryKeys.trainer.insights, days],
    queryFn: () => fetchTrainerInsights(days),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const d: TrainerInsights | null | undefined = q.data;

  const openPlans = () => {
    haptics.tap();
    openHomeStackScreen(navigation, "StoragePlan");
  };

  const runAction = (action: InsightSuggestion["action"]) => {
    haptics.tap();
    if (action === "plans") return openHomeStackScreen(navigation, "StoragePlan");
    if (action === "schedule") return openShellSurface(navigation, { surfaceId: "trainerSchedule" });
    if (action === "profile") return openShellSurface(navigation, { surfaceId: "professionalProfile" });
    if (action === "reviews") return openShellSurface(navigation, { surfaceId: "trainerReviews" });
  };

  const actionLabel: Partial<Record<InsightSuggestion["action"], string>> = {
    plans: t("trainerInsights.actions.plans", { defaultValue: "See plans" }),
    schedule: t("trainerInsights.actions.schedule", { defaultValue: "Open schedule" }),
    profile: t("trainerInsights.actions.profile", { defaultValue: "Edit profile" }),
    reviews: t("trainerInsights.actions.reviews", { defaultValue: "Reply to reviews" }),
  };

  const rangeLabel = (n: number) =>
    n === 365 ? t("trainerInsights.range.year", { defaultValue: "12 months" }) : t("trainerInsights.range.days", { defaultValue: "{{n}} days", n });

  const header = (
    <Header
      title={t("trainerInsights.screenTitle", { defaultValue: "Insights" })}
      subtitle={
        d
          ? t("trainerInsights.planLine", {
              defaultValue: "{{plan}} plan · up to {{range}} of history",
              plan: PLAN_LADDER.find((p) => p.level === d.plan.analyticsLevel)?.plan ?? "Free",
              range: rangeLabel(d.plan.maxDays),
            })
          : undefined
      }
      onBack={() => navigation.goBack()}
    />
  );

  if (!d) {
    return (
      <ScreenContainer>
        {header}
        {q.isError ? (
          <View style={s.content}>
            <Banner
              tone="danger"
              title={t("trainerInsights.errorTitle", { defaultValue: "Couldn't load your insights" })}
              description={t("trainerInsights.errorBody", { defaultValue: "Check your connection and try again." })}
              action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void q.refetch() }}
            />
          </View>
        ) : (
          <LoadingState />
        )}
      </ScreenContainer>
    );
  }

  const { current: cur, previous: prev, rates, change, plan } = d;
  const currentRank = PLAN_LADDER.findIndex((p) => p.level === plan.analyticsLevel);

  const funnel = [
    { key: "views", n: cur.profileViews },
    { key: "checkouts", n: cur.checkoutStarts },
    { key: "bookings", n: cur.bookings },
    { key: "completed", n: cur.completed },
  ];
  const funnelMax = Math.max(1, ...funnel.map((f) => f.n));

  const tiles = [
    { key: "completed", value: String(cur.completed), before: String(prev.completed) },
    { key: "cancelled", value: String(cur.cancelled), before: String(prev.cancelled) },
    { key: "checkouts", value: String(cur.checkoutStarts), before: String(prev.checkoutStarts) },
    {
      key: "rating",
      value: cur.avgRating != null ? `★ ${cur.avgRating.toFixed(1)}` : "—",
      before: null,
      note: cur.ratingCount
        ? t("trainerInsights.reviewsCount", { defaultValue: "{{count}} reviews", count: cur.ratingCount })
        : t("trainerInsights.noReviews", { defaultValue: "No reviews yet" }),
    },
  ];

  const rateRows = [
    { key: "viewToBooking", value: rates.viewToBooking },
    { key: "checkoutToBooking", value: rates.checkoutToBooking },
    { key: "completionRate", value: rates.completionRate },
    { key: "repeatStudentRate", value: rates.repeatStudentRate },
  ];

  const topHours = d.breakdown
    ? d.breakdown.byHour
        .map((n, h) => ({ h, n }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 3)
    : [];

  return (
    <ScreenContainer>
      {header}
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
      >
        <SegmentedControl
          compact
          value={String(days)}
          options={ALL_RANGES.map((n) => ({
            key: String(n),
            label: RANGE_KEY[n],
            badge: plan.ranges.includes(n) ? undefined : planFor(n),
          }))}
          onChange={(key) => {
            const n = Number(key);
            if (!plan.ranges.includes(n)) {
              haptics.tap();
              setLockedHint(n);
              return;
            }
            haptics.select();
            setLockedHint(null);
            setDays(n);
          }}
        />
        {lockedHint ? (
          <Banner
            tone="info"
            title={t("trainerInsights.rangeLockedTitle", {
              defaultValue: "{{range}} of history is part of {{plan}}",
              range: rangeLabel(lockedHint),
              plan: planFor(lockedHint),
            })}
            description={t("trainerInsights.rangeLockedBody", {
              defaultValue: "Your {{current}} plan shows up to {{max}}. Upgrade your locker plan to look further back.",
              current: PLAN_LADDER[currentRank]?.plan ?? "Free",
              max: rangeLabel(plan.maxDays),
            })}
            onDismiss={() => setLockedHint(null)}
            action={{ label: t("trainerInsights.actions.plans", { defaultValue: "See plans" }), onPress: openPlans }}
          />
        ) : null}

        {/* Signature: earnings hero with a plain-language summary. */}
        <View style={[s.hero, q.isFetching && { opacity: 0.7 }]}>
          <Text style={s.heroEyebrow}>
            {t("trainerInsights.heroEyebrow", { defaultValue: "Earned in the last {{range}}", range: rangeLabel(d.days) })}
          </Text>
          <View style={s.heroRow}>
            <Text style={s.heroValue}>{money(cur.earningsMinor)}</Text>
            <DeltaText value={change.earningsMinor} onBrand />
          </View>
          <Text style={s.heroSummary}>
            {cur.profileViews > 0
              ? t("trainerInsights.heroSummary", {
                  defaultValue: "{{views}} people viewed your profile and {{bookings}} booked a session.",
                  views: cur.profileViews,
                  bookings: cur.bookings,
                })
              : t("trainerInsights.heroSummaryNoViews", {
                  defaultValue: "No profile views yet in this period — the tips below help you get discovered.",
                })}
          </Text>
          <View style={s.heroStats}>
            {[
              { key: "bookings", value: cur.bookings, delta: change.bookings },
              { key: "views", value: cur.profileViews, delta: change.profileViews },
              { key: "enthusiasts", value: cur.students, delta: null },
            ].map((x) => (
              <View key={x.key} style={s.heroStat}>
                <View style={s.heroRow}>
                  <Text style={s.heroStatValue}>{x.value}</Text>
                  <DeltaText value={x.delta} onBrand />
                </View>
                <Text style={s.heroStatLabel}>{t(`trainerInsights.stat.${x.key}`)}</Text>
              </View>
            ))}
          </View>
          <Text style={s.heroFoot}>
            {t("trainerInsights.vsBefore", { defaultValue: "Arrows compare with the {{range}} before.", range: rangeLabel(d.days) })}
          </Text>
        </View>

        {d.suggestions.length ? (
          <View style={s.section}>
            <SectionHeader label={t("trainerInsights.suggestsTitle", { defaultValue: "NetQwix suggests" })} />
            {d.suggestions.map((sg) => {
              const tone = toneStyle(sg.tone, c);
              const label = actionLabel[sg.action];
              return (
                <View key={sg.id} style={[s.tip, { backgroundColor: tone.bg }]}>
                  <Icon name={tone.icon} size={18} color={tone.fg} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[s.cardTitle, { color: tone.fg }]}>
                      {t(`trainerInsights.tips.${sg.id}.title`, { defaultValue: sg.title })}
                    </Text>
                    <Text style={[typography.bodySm, { color: tone.fg }]}>
                      {t(`trainerInsights.tips.${sg.id}.body`, { defaultValue: sg.body })}
                    </Text>
                    {label ? (
                      <Pressable onPress={() => runAction(sg.action)} hitSlop={12} accessibilityRole="button" style={s.inlineLink}>
                        <Text style={[s.linkText, { color: tone.fg }]}>{label}</Text>
                        <Icon name="chevron-forward" size={14} color={tone.fg} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={s.section}>
          <SectionHeader label={t("trainerInsights.numbersTitle", { defaultValue: "Your numbers" })} />
          <View style={s.grid}>
            {tiles.map((tile) => (
              <View key={tile.key} style={s.tile}>
                <Text style={s.tileLabel}>{t(`trainerInsights.stat.${tile.key}`)}</Text>
                <Text style={s.tileValue}>{tile.value}</Text>
                <Text style={s.muted}>
                  {tile.note ?? t("trainerInsights.before", { defaultValue: "Before: {{value}}", value: tile.before })}
                </Text>
              </View>
            ))}
          </View>
          <Card variant="outlined" style={{ gap: space.sm }}>
            {rateRows.map((r, i) => (
              <View key={r.key} style={[s.rateRow, i > 0 && s.rateDivider]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>{t(`trainerInsights.rate.${r.key}.label`)}</Text>
                  <Text style={s.muted}>{t(`trainerInsights.rate.${r.key}.hint`)}</Text>
                </View>
                <Text style={s.rateValue}>{pct(r.value)}</Text>
              </View>
            ))}
          </Card>
        </View>

        <View style={s.section}>
          <SectionHeader label={t("trainerInsights.funnelTitle", { defaultValue: "From view to lesson" })} />
          {plan.funnel ? (
            <Card variant="outlined" style={{ gap: space.md }}>
              {funnel.map((f, i) => {
                const prevN = i > 0 ? funnel[i - 1].n : 0;
                return (
                  <View key={f.key} style={{ gap: space.xs }}>
                    <View style={s.rowBetween}>
                      <Text style={s.cardTitle}>{t(`trainerInsights.funnel.${f.key}`)}</Text>
                      <Text style={s.cardTitle}>{f.n}</Text>
                    </View>
                    <View style={s.funnelTrack}>
                      <View style={[s.funnelFill, { width: `${Math.max(2, (f.n / funnelMax) * 100)}%` }]} />
                    </View>
                    {i > 0 && prevN > 0 ? (
                      <Text style={s.muted}>
                        {t("trainerInsights.funnelStep", {
                          defaultValue: "{{n}} of {{prev}} made it to this step ({{rate}})",
                          n: f.n,
                          prev: prevN,
                          rate: pct(f.n / prevN),
                        })}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          ) : (
            <LockedCard
              title={t("trainerInsights.funnelTitle", { defaultValue: "From view to lesson" })}
              plan="Plus"
              body={t("trainerInsights.locked.funnel", {
                defaultValue: "See where enthusiasts drop off between viewing your profile and finishing a lesson.",
              })}
              onSeePlans={openPlans}
            />
          )}
        </View>

        <View style={s.section}>
          <SectionHeader label={t("trainerInsights.trendTitle", { defaultValue: "Over time" })} />
          {d.trend ? (
            <Card variant="outlined" style={{ gap: space.md }}>
              <SegmentedControl
                compact
                value={trendMetric}
                options={[
                  { key: "bookings", label: t("trainerInsights.stat.bookings") },
                  { key: "earnings", label: t("trainerInsights.stat.earnings", { defaultValue: "Earnings" }) },
                ]}
                onChange={(k) => {
                  haptics.select();
                  setTrendMetric(k);
                }}
              />
              <Bars
                values={d.trend.buckets.map((b) => (trendMetric === "bookings" ? b.bookings : b.earningsMinor))}
                labels={d.trend.buckets.map((b) => b.label)}
                format={trendMetric === "earnings" ? (n) => `$${Math.round(n / 100)}` : undefined}
              />
              <Text style={s.muted}>
                {d.trend.unit === "month"
                  ? t("trainerInsights.byMonth", { defaultValue: "Each bar is one month." })
                  : t("trainerInsights.byWeek", { defaultValue: "Each bar is one week (starting Monday)." })}
              </Text>
            </Card>
          ) : (
            <LockedCard
              title={t("trainerInsights.trendTitle", { defaultValue: "Over time" })}
              plan="Plus"
              body={t("trainerInsights.locked.trend", {
                defaultValue: "Week-by-week bookings and earnings, so you can spot slow weeks early.",
              })}
              onSeePlans={openPlans}
            />
          )}
        </View>

        <View style={s.section}>
          <SectionHeader label={t("trainerInsights.whenTitle", { defaultValue: "When and who" })} />
          {d.breakdown ? (
            <>
              <Card variant="outlined" style={{ gap: space.md }}>
                <Text style={s.cardTitle}>{t("trainerInsights.busiestDays", { defaultValue: "Busiest days" })}</Text>
                <Bars
                  values={d.breakdown.byWeekday}
                  labels={WEEKDAY_KEYS.map((k) => t(`trainerInsights.weekday.${k}`))}
                />
                <Text style={s.cardTitle}>{t("trainerInsights.peakHours", { defaultValue: "Peak lesson times" })}</Text>
                {topHours.length ? (
                  <View style={s.pills}>
                    {topHours.map((x) => (
                      <Pill
                        key={x.h}
                        tone="brand"
                        icon="time-outline"
                        label={t("trainerInsights.hourPill", {
                          defaultValue: "{{hour}} · {{count}} lessons",
                          hour: hourLabel(x.h),
                          count: x.n,
                        })}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={s.muted}>{t("trainerInsights.noLessons", { defaultValue: "No lessons in this period yet." })}</Text>
                )}
                <Text style={s.muted}>
                  {t("trainerInsights.peakHint", { defaultValue: "Keep these times open in your schedule — that's when enthusiasts book you." })}
                </Text>
              </Card>
              <Card variant="outlined" style={{ gap: space.sm }}>
                <Text style={s.cardTitle}>{t("trainerInsights.topEnthusiasts", { defaultValue: "Top enthusiasts" })}</Text>
                {d.breakdown.topStudents.length ? (
                  d.breakdown.topStudents.map((st, i) => (
                    <View key={st.id} style={s.personRow}>
                      <Text style={s.rank}>{i + 1}</Text>
                      <Avatar uri={st.avatar} name={st.name} size="sm" />
                      <Text style={[s.cardTitle, { flex: 1 }]} numberOfLines={1}>{st.name}</Text>
                      <Text style={s.muted}>
                        {t("trainerInsights.sessionsCount", { defaultValue: "{{count}} sessions", count: st.sessions })}
                      </Text>
                    </View>
                  ))
                ) : (
                  <Text style={s.muted}>{t("trainerInsights.noLessons", { defaultValue: "No lessons in this period yet." })}</Text>
                )}
              </Card>
            </>
          ) : (
            <LockedCard
              title={t("trainerInsights.whenTitle", { defaultValue: "When and who" })}
              plan="Pro"
              body={t("trainerInsights.locked.breakdown", {
                defaultValue: "Your busiest days, peak lesson times and the enthusiasts who book you most.",
              })}
              onSeePlans={openPlans}
            />
          )}
        </View>

        <View style={s.section}>
          <SectionHeader label={t("trainerInsights.ladderTitle", { defaultValue: "What each locker plan shows" })} />
          <Card variant="outlined" style={{ gap: 0 }}>
            {PLAN_LADDER.map((p, i) => {
              const included = i <= currentRank;
              const isCurrent = i === currentRank;
              return (
                <View key={p.level} style={[s.ladderRow, i > 0 && s.rateDivider]}>
                  <Icon
                    name={included ? "checkmark-circle" : "lock-closed-outline"}
                    size={20}
                    color={included ? c.success : c.textMuted}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={s.ladderHead}>
                      <Text style={[s.cardTitle, !included && { color: c.textMuted }]}>{p.plan}</Text>
                      {isCurrent ? <Pill tone="brand" label={t("trainerInsights.yourPlan", { defaultValue: "Your plan" })} /> : null}
                    </View>
                    <Text style={s.muted}>
                      {[
                        t("trainerInsights.ladder.history", { defaultValue: "Up to {{range}}", range: rangeLabel(p.maxDays) }),
                        ...p.adds.map((a) => t(`trainerInsights.ladder.${a}`)),
                      ].join(" · ")}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Card>
          {currentRank < PLAN_LADDER.length - 1 ? (
            <Button
              label={t("trainerInsights.comparePlans", { defaultValue: "Compare locker plans" })}
              variant="secondary"
              onPress={openPlans}
            />
          ) : null}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      content: { padding: space.md, paddingBottom: space.xxl, gap: space.md },
      section: { gap: space.sm },
      muted: { ...typography.caption, color: p.textMuted },
      cardTitle: { ...typography.label, color: p.text },
      linkText: { ...typography.label, color: p.brand },
      inlineLink: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: space.xs, minHeight: 28 },
      rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      hero: { backgroundColor: p.brandHero, borderRadius: radii.lg, padding: space.lg, gap: space.sm },
      heroEyebrow: { ...typography.label, color: p.brandTextOn, opacity: 0.8 },
      heroRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      heroValue: { ...typography.displayMd, color: p.brandTextOn },
      heroSummary: { ...typography.bodyMd, color: p.brandTextOn, opacity: 0.9 },
      heroStats: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
      heroStat: { flex: 1, backgroundColor: p.brandHeroTint, borderRadius: radii.md, padding: space.sm, gap: 2 },
      heroStatValue: { ...typography.titleSm, color: p.brandTextOn },
      heroStatLabel: { ...typography.caption, color: p.brandTextOn, opacity: 0.8 },
      heroFoot: { ...typography.caption, color: p.brandTextOn, opacity: 0.7 },
      tip: { flexDirection: "row", gap: space.sm, padding: space.md, borderRadius: radii.md },
      grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      tile: { flexBasis: "47%", flexGrow: 1, backgroundColor: p.surfaceMuted, borderRadius: radii.md, padding: space.md, gap: 2 },
      tileLabel: { ...typography.caption, color: p.textMuted, fontWeight: "600" },
      tileValue: { ...typography.titleMd, color: p.text },
      rateRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.xs },
      rateDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, paddingTop: space.sm },
      rateValue: { ...typography.titleSm, color: p.brand },
      funnelTrack: { height: 10, borderRadius: radii.pill, backgroundColor: p.surfaceMuted, overflow: "hidden" },
      funnelFill: { height: "100%", borderRadius: radii.pill, backgroundColor: p.brand },
      bars: { flexDirection: "row", alignItems: "flex-end", height: 150, gap: space.xs },
      barCol: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 4 },
      barTrack: { flex: 1, width: "100%", justifyContent: "flex-end" },
      barValue: { ...typography.caption, fontSize: 10, color: p.textMuted },
      barLabel: { ...typography.caption, fontSize: 10, color: p.textMuted },
      pills: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
      personRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
      rank: { ...typography.label, color: p.textMuted, width: 16, textAlign: "center" },
      lockedCard: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
      lockedIcon: {
        width: 36,
        height: 36,
        borderRadius: radii.pill,
        backgroundColor: p.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      ladderRow: { flexDirection: "row", gap: space.sm, alignItems: "flex-start", paddingVertical: space.sm },
      ladderHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
    })
  );
}
