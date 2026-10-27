import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, space, useThemeColors } from "../../theme";
import { Skeleton } from "./Skeleton";

/** Stacked text-line placeholders; the last line is shorter. */
export function SkeletonText({ lines = 3, style }: { lines?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: space.sm }, style]}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={12} width={i === lines - 1 && lines > 1 ? "60%" : "100%"} />
      ))}
    </View>
  );
}

/** Avatar + two lines: generic list row placeholder. */
export function SkeletonRow({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      <Skeleton width={44} height={44} radius={22} />
      <View style={styles.flex}>
        <Skeleton height={14} width="55%" />
        <Skeleton height={12} width="80%" />
      </View>
    </View>
  );
}

/** Media block + text: generic card placeholder (rail items, grids). */
export function SkeletonCard({ width = 220, mediaHeight = 124 }: { width?: number; mediaHeight?: number }) {
  const c = useThemeColors();
  return (
    <View
      style={[
        styles.card,
        { width, backgroundColor: c.surfaceElevated, borderColor: c.border },
      ]}
    >
      <Skeleton height={mediaHeight} radius={radii.md} />
      <View style={styles.cardText}>
        <Skeleton height={14} width="70%" />
        <Skeleton height={12} width="45%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.smd },
  flex: { flex: 1, gap: space.sm },
  card: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.sm,
    gap: space.sm,
  },
  cardText: { gap: space.sm, paddingHorizontal: space.xs, paddingBottom: space.xs },
});
