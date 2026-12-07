import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../../components/ui/Icon";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { InsightCard } from "./InsightCard";
import { StatStrip, type Stat } from "./StatTiles";

type Props = {
  title: string;
  /** Viewers, bookings, completed: left to right. */
  steps: Stat[];
  summary: string;
  demand: Stat[] | null;
  tip: { title: string; body: string; button: string };
  onPress: () => void;
};

/** How views become lessons, and the one thing to do about it. */
export function GetBookedCard({ title, steps, summary, demand, tip, onPress }: Props) {
  const c = useThemeColors();
  return (
    <InsightCard title={title}>
      <View style={styles.flow}>
        {steps.map((s, i) => (
          <React.Fragment key={s.label}>
            {i > 0 ? <Icon name="chevron-forward" size={14} color={c.textMuted} /> : null}
            <View style={[styles.step, { backgroundColor: c.surface }]} accessible accessibilityLabel={`${s.label}: ${s.value}`}>
              <Text style={[typography.titleMd, { color: c.textHeading }]} numberOfLines={1} adjustsFontSizeToFit>
                {s.value}
              </Text>
              <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
                {s.label}
              </Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      <Text style={[typography.bodySm, { color: c.textSecondary }]}>{summary}</Text>
      {demand ? <StatStrip stats={demand} divided /> : null}
      <View style={[styles.tip, { backgroundColor: c.brandAccentSubtle }]}>
        <Text style={[typography.subtitle, { color: c.textHeading }]}>{tip.title}</Text>
        <Text style={[typography.bodySm, { color: c.textSecondary }]}>{tip.body}</Text>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.brandHero }, pressed && { opacity: 0.85 }]}
        >
          <Text style={[typography.labelStrong, { color: c.brandTextOn }]}>{tip.button}</Text>
        </Pressable>
      </View>
    </InsightCard>
  );
}

const styles = StyleSheet.create({
  flow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  step: { flex: 1, borderRadius: radii.md, paddingVertical: space.sm, alignItems: "center" },
  tip: { borderRadius: radii.md, padding: space.smd, gap: space.xs },
  button: {
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.xs,
  },
});
