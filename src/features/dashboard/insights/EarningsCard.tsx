import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { DeltaChip } from "../../../components/ui/DeltaChip";
import { space, typography, useThemeColors } from "../../../theme";
import { BarTrend } from "./Charts";
import { InsightCard } from "./InsightCard";
import { StatStrip, type Stat } from "./StatTiles";

type Props = {
  title: string;
  amount: string;
  change: number | null;
  compareLabel: string;
  /** Hidden on plans without history. */
  trend: { values: number[]; labels: string[]; format: (n: number) => string } | null;
  stats: Stat[];
  actionLabel: string;
  onPress: () => void;
};

/** The one answer at the top: what you earned, which way it is going, what is still coming. */
export function EarningsCard({ title, amount, change, compareLabel, trend, stats, actionLabel, onPress }: Props) {
  const c = useThemeColors();
  return (
    <InsightCard actionLabel={actionLabel} onAction={onPress}>
      <View>
        <Text style={[typography.bodySm, { color: c.textMuted }]}>{title}</Text>
        <Text style={[typography.displaySm, styles.amount, { color: c.textHeading }]} numberOfLines={1} adjustsFontSizeToFit>
          {amount}
        </Text>
        <View style={styles.compare}>
          <DeltaChip value={change} />
          <Text style={[typography.caption, { color: c.textMuted }]}>{compareLabel}</Text>
        </View>
      </View>
      {trend ? <BarTrend {...trend} /> : null}
      <StatStrip stats={stats} divided />
    </InsightCard>
  );
}

const styles = StyleSheet.create({
  amount: { fontVariant: ["tabular-nums"] },
  compare: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.xxs },
});
