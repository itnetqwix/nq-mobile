import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { apiClient } from "../../../../api/client";
import { API_ROUTES } from "../../../../config/apiRoutes";
import { queryKeys } from "../../../../lib/queryKeys";
import { space, typography, useThemeColors } from "../../../../theme";

type Insights = {
  days: number;
  current: { profileViews: number; bookings: number; earningsMinor: number; avgRating: number | null };
  rates: { viewToBooking: number | null; repeatStudentRate: number | null };
  change: { profileViews: number | null; bookings: number | null; earningsMinor: number | null };
};

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const delta = (v: number | null) =>
  v == null || v === 0 ? "" : ` ${v > 0 ? "▲" : "▼"}${Math.abs(Math.round(v * 100))}%`;

/** Trainer home: last-30-day funnel + retention vs the prior 30 days (`GET /trainer/insights`). */
export function TrainerInsightsCard() {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const q = useQuery({
    queryKey: queryKeys.trainer.insights,
    queryFn: async () => {
      const res = await apiClient.get(API_ROUTES.trainer.insights, { params: { days: 30 } });
      return (res.data?.data ?? null) as Insights | null;
    },
    staleTime: 5 * 60_000,
  });

  const d = q.data;
  if (!d) return null;

  const tiles = [
    { label: t("trainerInsights.views"), value: String(d.current.profileViews), change: d.change.profileViews },
    { label: t("trainerInsights.bookings"), value: String(d.current.bookings), change: d.change.bookings },
    {
      label: t("trainerInsights.earnings"),
      value: `$${(d.current.earningsMinor / 100).toFixed(0)}`,
      change: d.change.earningsMinor,
    },
    { label: t("trainerInsights.conversion"), value: pct(d.rates.viewToBooking), change: null },
    { label: t("trainerInsights.repeat"), value: pct(d.rates.repeatStudentRate), change: null },
    {
      label: t("trainerInsights.rating"),
      value: d.current.avgRating != null ? `★ ${d.current.avgRating.toFixed(1)}` : "—",
      change: null,
    },
  ];

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: c.text }]}>{t("trainerInsights.title", { days: d.days })}</Text>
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
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  title: { ...typography.subtitle },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  tile: { flexBasis: "31%", flexGrow: 1, padding: space.sm, borderRadius: 10, gap: 2 },
  label: { ...typography.caption },
  value: { ...typography.label, fontWeight: "800" },
});
