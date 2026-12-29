import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, typography, useThemeColors } from "../../../theme";

export type Stat = { label: string; value: string; /** Stable key when labels can repeat (two people with one name). */ key?: string };

/** Up to three figures side by side. */
export function StatStrip({ stats, divided }: { stats: Stat[]; divided?: boolean }) {
  const c = useThemeColors();
  return (
    <View style={[styles.strip, divided && [styles.divided, { borderTopColor: c.inputBorder }]]}>
      {stats.map((s) => (
        <View key={s.key ?? s.label} style={styles.cell} accessible accessibilityLabel={`${s.label}: ${s.value}`}>
          <Text style={[typography.amountMd, { color: c.textHeading }]} numberOfLines={1} adjustsFontSizeToFit>
            {s.value}
          </Text>
          <Text style={[typography.caption, { color: c.textMuted }]}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** One figure per line: label on the left, value on the right. */
export function StatRows({ stats }: { stats: Stat[] }) {
  const c = useThemeColors();
  return (
    <View>
      {stats.map((s, i) => (
        <View
          key={s.key ?? s.label}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.inputBorder }]}
          accessible
          accessibilityLabel={`${s.label}: ${s.value}`}
        >
          <Text style={[typography.bodyMd, styles.label, { color: c.textSecondary }]}>{s.label}</Text>
          <Text style={[typography.amountSm, { color: c.textHeading }]}>{s.value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: space.smd },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.smd },
  cell: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: space.smd, minHeight: 40 },
  label: { flex: 1 },
});
