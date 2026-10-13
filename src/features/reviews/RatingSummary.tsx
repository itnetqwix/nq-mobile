import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../theme";
import { StarRatingDisplay } from "./StarRatingDisplay";
import { ratingDistribution } from "./ratingUtils";

type Props = { average: number | null | undefined; count: number; ratings: number[] };

/** Big average + 5→1 star distribution bars. */
export function RatingSummary({ average, count, ratings }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const dist = ratingDistribution(ratings);
  const max = Math.max(1, ...dist);
  if (!count || average == null) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.left}>
        <Text style={styles.avg}>{average.toFixed(1)}</Text>
        <StarRatingDisplay value={average} size={16} />
        <Text style={styles.count}>
          {t("reviews.count", { defaultValue: "{{count}} reviews", count })}
        </Text>
      </View>
      <View style={styles.bars}>
        {dist.map((n, i) => (
          <View key={i} style={styles.barRow}>
            <Text style={styles.barLabel}>{5 - i}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(n / max) * 100}%` }]} />
            </View>
            <Text style={styles.barCount}>{n}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.lg,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: p.surfaceElevated,
        borderWidth: 1,
        borderColor: p.borderSubtle,
      },
      left: { alignItems: "center", gap: 4, minWidth: 88 },
      avg: { fontSize: 40, fontWeight: "800", color: p.text, lineHeight: 46 },
      count: { ...typography.caption, color: p.textMuted },
      bars: { flex: 1, gap: 5 },
      barRow: { flexDirection: "row", alignItems: "center", gap: 6 },
      barLabel: { ...typography.caption, color: p.textMuted, width: 10, textAlign: "right" },
      track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: p.neutral200, overflow: "hidden" },
      fill: { height: 6, borderRadius: 3, backgroundColor: p.warning },
      barCount: { ...typography.caption, color: p.textMuted, width: 20 },
    })
  );
}
