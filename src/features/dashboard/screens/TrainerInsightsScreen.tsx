import React, { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  Avatar,
  Banner,
  AppText,
  Button,
  Card,
  DeltaChip,
  EmptyState,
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
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { openHomeStackScreen, openShellSurface } from "../../../navigation/openShellSurface";
import type { HomeStackParamList } from "../../../navigation/types";
import { radii, space, typography, useThemeColors, useThemedStyles, type AppColors } from "../../../theme";
import {
  ALL_RANGES,
  PLAN_LADDER,
  fetchTrainerInsights,
  hourLabel,
  isEmptyWindow,
  money,
  moneyCompact,
  pct,
  planFor,
  relChange,
  type InsightSuggestion,
  type TrainerInsights,
} from "../lib/trainerInsights";

type Nav = NativeStackNavigationProp<HomeStackParamList>;

const RANGE_SHORT_KEY: Record<number, string> = { 7: "d7", 30: "d30", 90: "d90", 180: "d180", 365: "d365" };
const RANGE_SHORT_DEFAULT: Record<number, string> = { 7: "7D", 30: "30D", 90: "90D", 180: "6M", 365: "1Y" };
const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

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

function Bars({
  values,
  labels,
  format,
  metricLabel,
}: {
  values: number[];
  labels: string[];
  format?: (n: number) => string;
  metricLabel: string;
}) {
  const s = useStyles();
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const [picked, setPicked] = useState<number | null>(null);
  const fmt = format ?? ((n: number) => String(n));
  const max = Math.max(1, ...values);
  const showValues = values.length <= 8;
  const readout =
    picked != null && picked < values.length
      ? t("trainerInsights.barReadout", {
          defaultValue: "{{label}}: {{value}}",
          label: labels[picked],
          value: fmt(values[picked]),
        })
      : t("trainerInsights.barHint", { defaultValue: "Tap a bar to see its value." });
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
        {readout}
      </AppText>
      <View style={s.bars}>
        {values.map((v, i) => (
          <Pressable
            key={`${labels[i]}-${i}`}
            style={s.barCol}
            onPress={() => {
              haptics.select();
              setPicked(i === picked ? null : i);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${metricLabel} ${labels[i]}: ${fmt(v)}`}
          >
            {showValues ? (
              <AppText variant="micro" tone="muted" numberOfLines={1}>
                {v > 0 ? fmt(v) : ""}
              </AppText>
            ) : null}
            <View style={s.barTrack}>
              <View
                style={{
                  height: v > 0 ? `${Math.max(4, (v / max) * 100)}%` : 0,
                  backgroundColor: i === picked ? c.brandAccent : c.brand,
                  borderRadius: radii.sm / 2,
                }}
              />
            </View>
            <AppText variant="micro" tone="muted" numberOfLines={1}>
              {labels[i]}
            </AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function LoadingState() {
  const s = useStyles();
  return (
    <View style={s.content}>
      <Skeleton height={44} radius={radii.pill} />
      <Skeleton height={200} radius={radii.lg} />
      <Skeleton height={84} radius={radii.md} />
      <Skeleton height={84} radius={radii.md} />
      <Skeleton height={168} radius={radii.lg} />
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

  const canBuy = canPurchaseLockerPlans();
  const openPlans = () => {
    haptics.tap();
    openHomeStackScreen(navigation, "StoragePlan");
  };

  const runAction = (action: InsightSuggestion["action"]) => {
    haptics.tap();
    if (action === "plans") return canBuy ? openHomeStackScreen(navigation, "StoragePlan") : undefined;
    if (action === "schedule") return openShellSurface(navigation, { surfaceId: "trainerSchedule" });
    if (action === "profile") return openShellSurface(navigation, { surfaceId: "professionalProfile" });
    if (action === "reviews") return openShellSurface(navigation, { surfaceId: "trainerReviews" });
  };

  const actionLabel: Partial<Record<InsightSuggestion["action"], string>> = {
    // iOS: no plan purchase in-app, so no "See plans" link (Guideline 3.1.1).
    plans: canBuy ? t("trainerInsights.actions.plans", { defaultValue: "See plans" }) : undefined,
    schedule: t("trainerInsights.actions.schedule", { defaultValue: "Open schedule" }),
    profile: t("trainerInsights.actions.profile", { defaultValue: "Edit profile" }),
    reviews: t("trainerInsights.actions.reviews", { defaultValue: "Reply to reviews" }),
  };

  const rangeLabel = (n: number) =>
    n === 365 ? t("trainerInsights.range.year", { defaultValue: "12 months" }) : t("trainerInsights.range.days", { defaultValue: "{{n}} days", n });

  const deltaLabels = {
    flat: t("trainerInsights.deltaFlat", { defaultValue: "No change" }),
    none: t("trainerInsights.deltaNew", { defaultValue: "New" }),
  };
  /** Spoken sentence for a delta chip. */
  const deltaA11y = (metric: string, v: number | null | undefined) => {
    if (v == null || !Number.isFinite(v)) return t("trainerInsights.a11y.none", { defaultValue: "{{metric}}: nothing to compare yet", metric });
    const pctValue = Math.abs(Math.round(v * 100));
    if (pctValue === 0) return t("trainerInsights.a11y.flat", { defaultValue: "{{metric}}: no change versus the previous period", metric });
    return t(v > 0 ? "trainerInsights.a11y.up" : "trainerInsights.a11y.down", {
      defaultValue: v > 0 ? "{{metric}} up {{pct}} percent versus the previous period" : "{{metric}} down {{pct}} percent versus the previous period",
      metric,
      pct: pctValue,
    });
  };

  const header = (
    <View style={s.headerWrap}>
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
    </View>
  );

  if (!d) {
    return (
      <ScreenContainer scroll={false} padding={0}>
        {header}
        {q.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t("trainerInsights.errorTitle", { defaultValue: "Couldn't load your insights" })}
            description={t("trainerInsights.errorBody", { defaultValue: "Check your connection and try again." })}
            actionLabel={t("common.retry", { defaultValue: "Retry" })}
            onAction={() => void q.refetch()}
          />
        ) : q.isSuccess ? (
          <EmptyState
            icon="trending-up-outline"
            title={t("trainerInsights.emptyTitle", { defaultValue: "No activity yet" })}
            description={t("trainerInsights.emptyBody", {
              defaultValue: "Once enthusiasts view your profile and book, your numbers show up here.",
            })}
          />
        ) : (
          <LoadingState />
        )}
      </ScreenContainer>
    );
  }

  const { current: cur, previous: prev, rates, change, plan } = d;
  const currentRank = PLAN_LADDER.findIndex((p) => p.level === plan.analyticsLevel);
  const noActivity = isEmptyWindow(cur) && isEmptyWindow(prev);
  const fetchingNewRange = q.isPlaceholderData;

  const funnel = [
    { key: "views", n: cur.profileViews },
    { key: "checkouts", n: cur.checkoutStarts },
    { key: "bookings", n: cur.bookings },
    { key: "completed", n: cur.completed },
  ];
  const funnelMax = Math.max(1, ...funnel.map((f) => f.n));

  const tiles: Array<{ key: string; value: string; delta?: number | null; invert?: boolean; note?: string }> = [
    { key: "completed", value: String(cur.completed), delta: relChange(cur.completed, prev.completed) },
    { key: "cancelled", value: String(cur.cancelled), delta: relChange(cur.cancelled, prev.cancelled), invert: true },
    { key: "checkouts", value: String(cur.checkoutStarts), delta: relChange(cur.checkoutStarts, prev.checkoutStarts) },
    {
      key: "rating",
      value: cur.avgRating != null ? `★ ${cur.avgRating.toFixed(1)}` : "—",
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

  const locked = [
    !plan.funnel && { key: "funnel", title: t("trainerInsights.funnelTitle", { defaultValue: "From view to lesson" }), need: planFor("funnel"),
      body: t("trainerInsights.locked.funnel", { defaultValue: "See where enthusiasts drop off between viewing your profile and finishing a lesson." }) },
    !plan.trend && { key: "trend", title: t("trainerInsights.trendTitle", { defaultValue: "Over time" }), need: planFor("trend"),
      body: t("trainerInsights.locked.trend", { defaultValue: "Week-by-week bookings and earnings, so you can spot slow weeks early." }) },
    !plan.breakdown && { key: "breakdown", title: t("trainerInsights.whenTitle", { defaultValue: "When and who" }), need: planFor("breakdown"),
      body: t("trainerInsights.locked.breakdown", { defaultValue: "Your busiest days, peak lesson times and the enthusiasts who book you most." }) },
  ].filter(Boolean) as Array<{ key: string; title: string; need: string; body: string }>;

  const updatedAt = q.dataUpdatedAt
    ? new Date(q.dataUpdatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : null;

  const earningsFmt = trendMetric === "earnings" ? moneyCompact : undefined;

  return (
    <ScreenContainer scroll={false} padding={0}>
      {header}
      <ScrollView
        contentContainerStyle={s.content}
        stickyHeaderIndices={[0]}
        refreshControl={<RefreshControl refreshing={q.isRefetching && !fetchingNewRange} onRefresh={() => void q.refetch()} tintColor={c.brand} />}
      >
        <View style={s.stickyBar}>
          <SegmentedControl
            compact
            value={String(days)}
            options={ALL_RANGES.map((n) => ({
              key: String(n),
              label: t(`trainerInsights.rangeShort.${RANGE_SHORT_KEY[n]}`, { defaultValue: RANGE_SHORT_DEFAULT[n] }),
              badge: plan.ranges.includes(n) || !canBuy ? undefined : planFor(n),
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
          <View style={s.updatedRow}>
            <AppText variant="caption" tone="muted">
              {fetchingNewRange
                ? t("trainerInsights.loadingRange", { defaultValue: "Loading {{range}}…", range: rangeLabel(days) })
                : updatedAt
                  ? t("trainerInsights.updatedAt", { defaultValue: "Updated {{time}}", time: updatedAt })
                  : ""}
            </AppText>
            {q.isFetching ? <ActivityIndicator size="small" color={c.brand} /> : null}
          </View>
        </View>

        {q.isError ? (
          <Banner
            tone="warning"
            title={t("trainerInsights.refreshFailedTitle", { defaultValue: "Couldn't refresh: showing your last numbers" })}
            action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void q.refetch() }}
          />
        ) : null}

        {lockedHint ? (
          <Banner
            tone="info"
            title={t("trainerInsights.rangeLockedTitle", {
              defaultValue: "{{range}} of history is part of {{plan}}",
              range: rangeLabel(lockedHint),
              plan: planFor(lockedHint),
            })}
            description={t("trainerInsights.rangeLockedBody", {
              defaultValue: canBuy
                ? "Your {{current}} plan shows up to {{max}}. Upgrade your locker plan to look further back."
                : "Your {{current}} plan shows up to {{max}}.",
              current: PLAN_LADDER[currentRank]?.plan ?? "Free",
              max: rangeLabel(plan.maxDays),
            })}
            onDismiss={() => setLockedHint(null)}
            action={
              canBuy
                ? { label: t("trainerInsights.actions.plans", { defaultValue: "See plans" }), onPress: openPlans }
                : undefined
            }
          />
        ) : null}

        {noActivity ? (
          <Card variant="outlined">
            <EmptyState
              icon="trending-up-outline"
              title={t("trainerInsights.emptyTitle", { defaultValue: "No activity yet" })}
              description={t("trainerInsights.emptyBody", {
                defaultValue: "Once enthusiasts view your profile and book, your numbers show up here.",
              })}
              actionLabel={actionLabel.profile}
              onAction={() => runAction("profile")}
            />
          </Card>
        ) : (
          <View style={[s.hero, fetchingNewRange && { opacity: 0.6 }]}>
            <AppText variant="label" style={s.onBrand}>
              {t("trainerInsights.heroEyebrow", { defaultValue: "Earned in the last {{range}}", range: rangeLabel(d.days) })}
            </AppText>
            <View style={s.heroRow}>
              <AppText variant="displayMd" style={s.onBrand} adjustsFontSizeToFit numberOfLines={1}>
                {money(cur.earningsMinor)}
              </AppText>
              <DeltaChip
                value={change.earningsMinor}
                onBrand
                labels={deltaLabels}
                accessibilityLabel={deltaA11y(t("trainerInsights.stat.earnings", { defaultValue: "Earnings" }), change.earningsMinor)}
              />
            </View>
            <AppText variant="bodyMd" style={s.onBrand}>
              {cur.profileViews > 0
                ? t("trainerInsights.heroSummary", {
                    defaultValue: "{{views}} people viewed your profile and {{bookings}} booked a session.",
                    views: cur.profileViews,
                    bookings: cur.bookings,
                  })
                : t("trainerInsights.heroSummaryNoViews", {
                    defaultValue: "No profile views yet in this period, the tips below help you get discovered.",
                  })}
            </AppText>
            <View style={s.heroStats}>
              {[
                { key: "bookings", value: cur.bookings, delta: change.bookings as number | null | undefined },
                { key: "views", value: cur.profileViews, delta: change.profileViews as number | null | undefined },
                { key: "enthusiasts", value: cur.students, delta: undefined as number | null | undefined },
              ].map((x) => (
                <View key={x.key} style={s.heroStat}>
                  <AppText variant="titleSm" style={s.onBrand}>{x.value}</AppText>
                  <AppText variant="caption" style={s.onBrand}>{t(`trainerInsights.stat.${x.key}`)}</AppText>
                  {x.delta !== undefined ? (
                    <DeltaChip
                      value={x.delta}
                      onBrand
                      labels={deltaLabels}
                      accessibilityLabel={deltaA11y(t(`trainerInsights.stat.${x.key}`), x.delta)}
                    />
                  ) : null}
                </View>
              ))}
            </View>
            <AppText variant="caption" style={s.onBrand}>
              {t("trainerInsights.vsBefore", { defaultValue: "Arrows compare with the {{range}} before.", range: rangeLabel(d.days) })}
            </AppText>
          </View>
        )}

        {d.suggestions.length ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.suggestsTitle", { defaultValue: "NetQwix suggests" })} />
            {d.suggestions.slice(0, 3).map((sg) => {
              const tone = toneStyle(sg.tone, c);
              const label = actionLabel[sg.action];
              return (
                <View key={sg.id} style={[s.tip, { backgroundColor: tone.bg }]}>
                  <Icon name={tone.icon} size={18} color={tone.fg} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="label" style={{ color: tone.fg }}>
                      {t(`trainerInsights.tips.${sg.id}.title`, { defaultValue: sg.title })}
                    </AppText>
                    <AppText variant="bodySm" style={{ color: tone.fg }}>
                      {t(`trainerInsights.tips.${sg.id}.body`, { defaultValue: sg.body })}
                    </AppText>
                    {label ? (
                      <Pressable onPress={() => runAction(sg.action)} hitSlop={12} accessibilityRole="button" style={s.inlineLink}>
                        <AppText variant="label" style={{ color: tone.fg }}>{label}</AppText>
                        <Icon name="chevron-forward" size={14} color={tone.fg} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {!noActivity ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.numbersTitle", { defaultValue: "Your numbers" })} />
            <View style={s.grid}>
              {tiles.map((tile) => (
                <Pressable
                  key={tile.key}
                  style={s.tile}
                  disabled={tile.key !== "rating"}
                  onPress={() => runAction("reviews")}
                  accessibilityRole={tile.key === "rating" ? "button" : undefined}
                  accessibilityLabel={
                    tile.key === "rating"
                      ? t("trainerInsights.openReviews", { defaultValue: "Open your reviews" })
                      : undefined
                  }
                >
                  <AppText variant="captionStrong" tone="muted">{t(`trainerInsights.stat.${tile.key}`)}</AppText>
                  <AppText variant="titleMd">{tile.value}</AppText>
                  {tile.note ? (
                    <View style={s.noteRow}>
                      <AppText variant="caption" tone="muted">{tile.note}</AppText>
                      {tile.key === "rating" ? <Icon name="chevron-forward" size={14} color={c.textMuted} /> : null}
                    </View>
                  ) : (
                    <DeltaChip
                      value={tile.delta}
                      invert={tile.invert}
                      labels={deltaLabels}
                      accessibilityLabel={deltaA11y(t(`trainerInsights.stat.${tile.key}`), tile.delta)}
                    />
                  )}
                </Pressable>
              ))}
            </View>
            <Card variant="outlined" style={{ gap: space.sm }}>
              {rateRows.map((r, i) => (
                <View key={r.key} style={[s.rateRow, i > 0 && s.rateDivider]}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="label">{t(`trainerInsights.rate.${r.key}.label`)}</AppText>
                    <AppText variant="caption" tone="muted">{t(`trainerInsights.rate.${r.key}.hint`)}</AppText>
                  </View>
                  <AppText variant="titleSm" tone="accent" style={{ color: c.brand }}>{pct(r.value)}</AppText>
                </View>
              ))}
            </Card>
          </View>
        ) : null}

        {plan.funnel && !noActivity ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.funnelTitle", { defaultValue: "From view to lesson" })} />
            <Card variant="outlined" style={{ gap: space.md }}>
              {funnel.map((f, i) => {
                const prevN = i > 0 ? funnel[i - 1].n : 0;
                const stepLabel = t(`trainerInsights.funnel.${f.key}`);
                return (
                  <View
                    key={f.key}
                    style={{ gap: space.xs }}
                    accessible
                    accessibilityLabel={`${stepLabel}: ${f.n}`}
                    accessibilityValue={{ min: 0, max: funnelMax, now: f.n }}
                  >
                    <View style={s.rowBetween}>
                      <AppText variant="label">{stepLabel}</AppText>
                      <AppText variant="label">{f.n}</AppText>
                    </View>
                    <View style={s.funnelTrack}>
                      <View style={[s.funnelFill, { width: `${f.n > 0 ? Math.max(2, (f.n / funnelMax) * 100) : 0}%` }]} />
                    </View>
                    {i > 0 && prevN > 0 ? (
                      <AppText variant="caption" tone="muted">
                        {t("trainerInsights.funnelStep", {
                          defaultValue: "{{n}} of {{prev}} made it to this step ({{rate}})",
                          n: f.n,
                          prev: prevN,
                          rate: pct(f.n / prevN),
                        })}
                      </AppText>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          </View>
        ) : null}

        {plan.trend && d.trend && !noActivity ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.trendTitle", { defaultValue: "Over time" })} />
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
                key={trendMetric}
                metricLabel={t(`trainerInsights.stat.${trendMetric}`)}
                values={d.trend.buckets.map((b) => (trendMetric === "bookings" ? b.bookings : b.earningsMinor))}
                labels={d.trend.buckets.map((b) => b.label)}
                format={earningsFmt}
              />
              <AppText variant="caption" tone="muted">
                {d.trend.unit === "month"
                  ? t("trainerInsights.byMonth", { defaultValue: "Each bar is one month." })
                  : t("trainerInsights.byWeek", { defaultValue: "Each bar is one week (starting Monday)." })}
              </AppText>
            </Card>
          </View>
        ) : null}

        {plan.breakdown && d.breakdown && !noActivity ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.whenTitle", { defaultValue: "When and who" })} />
            <Card variant="outlined" style={{ gap: space.md }}>
              <AppText variant="label">{t("trainerInsights.busiestDays", { defaultValue: "Busiest days" })}</AppText>
              <Bars
                metricLabel={t("trainerInsights.stat.bookings")}
                values={d.breakdown.byWeekday}
                labels={WEEKDAY_KEYS.map((k) => t(`trainerInsights.weekday.${k}`))}
              />
              <AppText variant="label">{t("trainerInsights.peakHours", { defaultValue: "Peak lesson times" })}</AppText>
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
                <AppText variant="caption" tone="muted">{t("trainerInsights.noLessons", { defaultValue: "No lessons in this period yet." })}</AppText>
              )}
              <AppText variant="caption" tone="muted">
                {t("trainerInsights.peakHint", { defaultValue: "Keep these times open in your schedule, that's when enthusiasts book you." })}
              </AppText>
            </Card>
            <Card variant="outlined" style={{ gap: space.sm }}>
              <AppText variant="label">{t("trainerInsights.topEnthusiasts", { defaultValue: "Top enthusiasts" })}</AppText>
              {d.breakdown.topStudents.length ? (
                d.breakdown.topStudents.map((st, i) => (
                  <View key={st.id} style={s.personRow}>
                    <AppText variant="label" tone="muted" style={s.rank}>{i + 1}</AppText>
                    <Avatar uri={st.avatar} name={st.name} size="sm" />
                    <AppText variant="label" style={{ flex: 1 }} numberOfLines={1}>{st.name}</AppText>
                    <AppText variant="caption" tone="muted">
                      {t("trainerInsights.sessionsCount", { defaultValue: "{{count}} sessions", count: st.sessions })}
                    </AppText>
                  </View>
                ))
              ) : (
                <AppText variant="caption" tone="muted">{t("trainerInsights.noLessons", { defaultValue: "No lessons in this period yet." })}</AppText>
              )}
            </Card>
          </View>
        ) : null}

        {canBuy && locked.length ? (
          <View style={s.section}>
            <SectionHeader variant="title" label={t("trainerInsights.unlockTitle", { defaultValue: "More with a higher plan" })} />
            <Card variant="outlined" style={{ gap: space.md }}>
              {locked.map((l) => (
                <View key={l.key} style={s.lockedRow}>
                  <View style={s.lockedIcon}>
                    <Icon name="lock-closed-outline" size={18} color={c.brand} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="label">{l.title}</AppText>
                    <AppText variant="caption" tone="muted">{l.body}</AppText>
                  </View>
                  <Pill tone="brand" label={l.need} />
                </View>
              ))}
              <Button
                label={t("trainerInsights.comparePlans", { defaultValue: "Compare locker plans" })}
                variant="secondary"
                onPress={openPlans}
              />
            </Card>
          </View>
        ) : canBuy && currentRank < PLAN_LADDER.length - 1 ? (
          <Button
            label={t("trainerInsights.comparePlans", { defaultValue: "Compare locker plans" })}
            variant="secondary"
            onPress={openPlans}
          />
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      headerWrap: { paddingHorizontal: space.md },
      content: { paddingHorizontal: space.md, paddingBottom: space.xxl, gap: space.md },
      stickyBar: { backgroundColor: p.background, paddingTop: space.sm, paddingBottom: space.xs, gap: space.xs },
      updatedRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: space.lg },
      section: { gap: space.sm },
      inlineLink: { flexDirection: "row", alignItems: "center", gap: space.xxs, marginTop: space.xs, minHeight: 44 },
      noteRow: { flexDirection: "row", alignItems: "center", gap: space.xxs },
      rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      hero: { backgroundColor: p.brandHero, borderRadius: radii.lg, padding: space.lg, gap: space.sm },
      onBrand: { color: p.brandTextOn },
      heroRow: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
      heroStats: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
      heroStat: { flex: 1, backgroundColor: p.brandHeroTint, borderRadius: radii.md, padding: space.sm, gap: space.xxs },
      tip: { flexDirection: "row", gap: space.sm, padding: space.md, borderRadius: radii.md },
      grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      tile: { flexBasis: "47%", flexGrow: 1, backgroundColor: p.surfaceMuted, borderRadius: radii.md, padding: space.md, gap: space.xxs },
      rateRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.xs },
      rateDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, paddingTop: space.sm },
      funnelTrack: { height: space.sm + space.xxs, borderRadius: radii.pill, backgroundColor: p.surfaceMuted, overflow: "hidden" },
      funnelFill: { height: "100%", borderRadius: radii.pill, backgroundColor: p.brand },
      bars: { flexDirection: "row", alignItems: "flex-end", height: 160, gap: space.xs },
      barCol: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: space.xxs, minWidth: 24 },
      barTrack: { flex: 1, width: "100%", justifyContent: "flex-end", borderBottomWidth: 2, borderBottomColor: p.border },
      pills: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
      personRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
      rank: { width: space.md, textAlign: "center" },
      lockedRow: { flexDirection: "row", gap: space.md, alignItems: "center" },
      lockedIcon: {
        width: space.xl + space.xs,
        height: space.xl + space.xs,
        borderRadius: radii.pill,
        backgroundColor: p.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
}
