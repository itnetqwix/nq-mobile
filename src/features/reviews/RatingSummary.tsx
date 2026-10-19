import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../theme";
import { StarRatingDisplay } from "./StarRatingDisplay";
import { ratingDistribution } from "./ratingUtils";

type Props = {
  average: number | null | undefined;
  count: number;
  ratings: number[];
  /** When set, the 5→1 rows are tappable filters. */
  selectedStar?: number | null;
  onSelectStar?: (star: number | null) => void;
};

/** Big average + 5→1 star distribution bars. */
export function RatingSummary({ average, count, ratings, selectedStar, onSelectStar }: Props) {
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
        {dist.map((n, i) => {
          const starValue = 5 - i;
          const on = selectedStar === starValue;
          const row = (
            <View style={[styles.barRow, on && styles.barRowOn]}>
              <Text style={styles.barLabel}>{starValue}</Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${(n / max) * 100}%` }]} />
              </View>
              <Text style={styles.barCount}>{n}</Text>
            </View>
          );
          return onSelectStar ? (
            <Pressable
              key={i}
              onPress={() => onSelectStar(on ? null : starValue)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t("reviews.filterStarA11y", {
                defaultValue: "{{star}} star reviews: {{count}}",
                star: starValue,
                count: n,
              })}
              hitSlop={{ top: 4, bottom: 4 }}
            >
              {row}
            </Pressable>
          ) : (
            <React.Fragment key={i}>{row}</React.Fragment>
          );
        })}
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
      left: { alignItems: "center", gap: space.xs, minWidth: 88 },
      avg: { ...typography.displayMd, color: p.text },
      count: { ...typography.caption, color: p.textMuted },
      bars: { flex: 1, gap: space.xxs },
      barRow: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: space.xxs, paddingHorizontal: space.xs, borderRadius: radii.sm },
      barRowOn: { backgroundColor: p.brandSubtle },
      barLabel: { ...typography.caption, color: p.textMuted, width: 10, textAlign: "right" },
      track: { flex: 1, height: space.xs + space.xxs, borderRadius: radii.pill, backgroundColor: p.neutral200, overflow: "hidden" },
      fill: { height: space.xs + space.xxs, borderRadius: radii.pill, backgroundColor: p.warning },
      barCount: { ...typography.caption, color: p.textMuted, width: 20 },
    })
  );
}
