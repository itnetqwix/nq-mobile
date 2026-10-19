import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { AppText, Card, DeltaChip, Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../../lib/haptics";
import { queryKeys } from "../../../../lib/queryKeys";
import { radii, space, useThemeColors } from "../../../../theme";
import { fetchTrainerInsights, money, pct } from "../../lib/trainerInsights";

/** Trainer home: last-30-day snapshot (`GET /trainer/insights`); tap opens the full Insights screen. */
export function TrainerInsightsCard({ onPress }: { onPress?: () => void }) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const q = useQuery({
    queryKey: [...queryKeys.trainer.insights, 30],
    queryFn: () => fetchTrainerInsights(30),
    staleTime: 5 * 60_000,
  });

  const d = q.data;
  if (!d) {
    if (!q.isError) return null;
    return (
      <Pressable
        onPress={() => void q.refetch()}
        accessibilityRole="button"
        accessibilityLabel={t("common.retry", { defaultValue: "Retry" })}
      >
        <Card style={styles.card}>
          <AppText variant="subtitle">{t("trainerInsights.errorTitle", { defaultValue: "Couldn't load your insights" })}</AppText>
          <AppText variant="caption" tone="muted">{t("common.retry", { defaultValue: "Retry" })}</AppText>
        </Card>
      </Pressable>
    );
  }
  const tiles = [
    { label: t("trainerInsights.views"), value: String(d.current.profileViews), change: d.change.profileViews },
    { label: t("trainerInsights.bookings"), value: String(d.current.bookings), change: d.change.bookings },
    { label: t("trainerInsights.earnings"), value: money(d.current.earningsMinor), change: d.change.earningsMinor },
    { label: t("trainerInsights.conversion"), value: pct(d.rates.viewToBooking), change: undefined },
    { label: t("trainerInsights.repeat"), value: pct(d.rates.repeatStudentRate), change: undefined },
    {
      label: t("trainerInsights.rating"),
      value: d.current.avgRating != null ? `★ ${d.current.avgRating.toFixed(1)}` : "—",
      change: undefined,
    },
  ];

  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              haptics.tap();
              onPress();
            }
          : undefined
      }
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={t("trainerInsights.openAll", { defaultValue: "See all insights" })}
      style={({ pressed }) => (pressed ? { opacity: 0.9 } : null)}
    >
      <Card style={styles.card}>
        <View style={styles.head}>
          <AppText variant="subtitle" style={styles.titleText}>{t("trainerInsights.title", { days: d.days })}</AppText>
          {onPress ? (
            <View style={styles.link}>
              <AppText variant="label" style={{ color: c.brand }}>
                {t("trainerInsights.openAll", { defaultValue: "See all insights" })}
              </AppText>
              <Icon name="chevron-forward" size={14} color={c.brand} />
            </View>
          ) : null}
        </View>
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <View key={tile.label} style={[styles.tile, { backgroundColor: c.surfaceMuted }]}>
              <AppText variant="caption" tone="muted">{tile.label}</AppText>
              <AppText variant="labelStrong">{tile.value}</AppText>
              {tile.change !== undefined ? (
                <DeltaChip
                  value={tile.change}
                  labels={{
                    flat: t("trainerInsights.deltaFlat", { defaultValue: "No change" }),
                    none: t("trainerInsights.deltaNew", { defaultValue: "New" }),
                  }}
                />
              ) : null}
            </View>
          ))}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  link: { flexDirection: "row", alignItems: "center", gap: 2 },
  titleText: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  tile: { flexBasis: "31%", flexGrow: 1, padding: space.sm, borderRadius: radii.md, gap: space.xxs },
});
