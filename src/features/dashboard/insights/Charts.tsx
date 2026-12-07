import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { haptics } from "../../../lib/haptics";
import { radii, space, typography, useThemeColors } from "../../../theme";

/** Bars with one readout line; tap a bar to read it. */
export function BarTrend({
  values,
  labels,
  format,
}: {
  values: number[];
  labels: string[];
  format: (n: number) => string;
}) {
  const c = useThemeColors();
  const [picked, setPicked] = useState<number | null>(null);
  const i = picked != null && picked < values.length ? picked : values.length - 1;
  const max = Math.max(1, ...values);
  const every = Math.ceil(values.length / 5);
  return (
    <View style={styles.gap}>
      <Text style={[typography.caption, { color: c.textMuted }]} accessibilityLiveRegion="polite">
        {labels[i]}: <Text style={[typography.captionStrong, { color: c.textHeading }]}>{format(values[i] ?? 0)}</Text>
      </Text>
      <View style={[styles.bars, { borderBottomColor: c.inputBorder }]}>
        {values.map((v, n) => (
          <Pressable
            key={`${labels[n]}-${n}`}
            style={styles.barCol}
            onPress={() => {
              haptics.select();
              setPicked(n);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${labels[n]}: ${format(v)}`}
          >
            <View
              style={[
                styles.bar,
                {
                  height: v > 0 ? `${Math.max(4, (v / max) * 100)}%` : 2,
                  backgroundColor: v > 0 ? (n === i ? c.brand : c.brandAccent) : c.inputBorder,
                  opacity: v > 0 && n !== i ? 0.4 : 1,
                },
              ]}
            />
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        {labels.map((l, n) => (
          <Text key={`${l}-${n}`} style={[typography.caption, styles.axisLabel, { color: c.textMuted }]} numberOfLines={1}>
            {(values.length - 1 - n) % every === 0 ? l : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Weekday rows by time of day; darker means more lessons, and the count is printed. */
export function TimeGrid({ grid, days, bands }: { grid: number[][]; days: string[]; bands: string[] }) {
  const c = useThemeColors();
  const max = Math.max(1, ...grid.flat());
  return (
    <View style={styles.gap}>
      <View style={styles.gridRow}>
        <View style={styles.day} />
        {bands.map((b) => (
          <Text key={b} style={[typography.caption, styles.cellText, { color: c.textMuted }]} numberOfLines={1}>
            {b}
          </Text>
        ))}
      </View>
      {grid.map((row, d) => (
        <View key={days[d]} style={styles.gridRow}>
          <Text style={[typography.caption, styles.day, { color: c.textMuted }]}>{days[d]}</Text>
          {row.map((n, b) => (
            <View key={bands[b]} style={styles.cell} accessible accessibilityLabel={`${days[d]} ${bands[b]}: ${n}`}>
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.cellFill,
                  { backgroundColor: n ? c.brandAccent : c.inputBorder, opacity: n ? 0.18 + 0.82 * (n / max) : 0.35 },
                ]}
              />
              <Text style={[typography.captionStrong, { color: n / max > 0.5 ? c.brandTextOn : c.textHeading }]}>{n || ""}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.xs },
  bars: { flexDirection: "row", alignItems: "flex-end", height: 72, gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  barCol: { flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center" },
  bar: { width: "100%", maxWidth: 24, borderTopLeftRadius: radii.sm / 2, borderTopRightRadius: radii.sm / 2 },
  axis: { flexDirection: "row", gap: space.xs },
  axisLabel: { flex: 1, textAlign: "center", overflow: "visible" },
  gridRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  day: { width: 36 },
  cell: { flex: 1, height: 24, alignItems: "center", justifyContent: "center" },
  cellFill: { borderRadius: radii.sm / 2 },
  cellText: { flex: 1, textAlign: "center" },
});
