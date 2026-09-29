import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Card, Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../../lib/haptics";
import { queryKeys } from "../../../../lib/queryKeys";
import { space, typography, useThemeColors } from "../../../../theme";
import { fetchTrainerInsights, money, pct } from "../../lib/trainerInsights";

const delta = (v: number | null) =>
  v == null || v === 0 ? "" : ` ${v > 0 ? "▲" : "▼"}${Math.abs(Math.round(v * 100))}%`;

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
  if (!d) return null;
  const tip = d.suggestions.find((s) => s.tone !== "upgrade");

  const tiles = [
    { label: t("trainerInsights.views"), value: String(d.current.profileViews), change: d.change.profileViews },
    { label: t("trainerInsights.bookings"), value: String(d.current.bookings), change: d.change.bookings },
    { label: t("trainerInsights.earnings"), value: money(d.current.earningsMinor), change: d.change.earningsMinor },
    { label: t("trainerInsights.conversion"), value: pct(d.rates.viewToBooking), change: null },
    { label: t("trainerInsights.repeat"), value: pct(d.rates.repeatStudentRate), change: null },
    {
      label: t("trainerInsights.rating"),
      value: d.current.avgRating != null ? `★ ${d.current.avgRating.toFixed(1)}` : "—",
      change: null,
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
          <Text style={[styles.title, { color: c.text }]}>{t("trainerInsights.title", { days: d.days })}</Text>
          {onPress ? (
            <View style={styles.link}>
              <Text style={[typography.label, { color: c.brand }]}>
                {t("trainerInsights.openAll", { defaultValue: "See all insights" })}
              </Text>
              <Icon name="chevron-forward" size={14} color={c.brand} />
            </View>
          ) : null}
        </View>
        <View style={styles.grid}>
          {tiles.map((tile) => (
            <View key={tile.label} style={[styles.tile, { backgroundColor: c.surfaceMuted }]}>
              <Text style={[styles.label, { color: c.textMuted }]}>{tile.label}</Text>
              <Text style={[styles.value, { color: c.text }]}>
                {tile.value}
                {tile.change ? (
                  <Text style={{ color: tile.change > 0 ? c.success : c.danger }}>{delta(tile.change)}</Text>
                ) : null}
              </Text>
            </View>
          ))}
        </View>
        {tip ? (
          <View style={[styles.tip, { backgroundColor: c.warningSubtle }]}>
            <Icon name="bulb-outline" size={14} color={c.warningText} />
            <Text style={[typography.caption, { color: c.warningText, flex: 1 }]} numberOfLines={2}>
              {t("trainerInsights.suggestsPrefix", { defaultValue: "NetQwix suggests:" })}{" "}
              {t(`trainerInsights.tips.${tip.id}.title`, { defaultValue: tip.title })}
            </Text>
          </View>
        ) : null}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  link: { flexDirection: "row", alignItems: "center", gap: 2 },
  title: { ...typography.subtitle },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  tile: { flexBasis: "31%", flexGrow: 1, padding: space.sm, borderRadius: 10, gap: 2 },
  label: { ...typography.caption },
  value: { ...typography.label, fontWeight: "800" },
  tip: { flexDirection: "row", alignItems: "center", gap: space.xs, padding: space.sm, borderRadius: 10 },
});
