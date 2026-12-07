import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "../../../components/ui/Icon";
import { radii, space, typography, useThemeColors } from "../../../theme";

export type InsightAction = {
  id: string;
  title: string;
  button: string;
  tone: "urgent" | "grow";
};

const ICONS: Record<string, IconName> = {
  pending_requests: "calendar-outline",
  set_up_payouts: "wallet-outline",
  add_availability: "time-outline",
  overdue_game_plans: "document-text-outline",
  complete_profile: "person-outline",
  waitlist: "people-outline",
  reply_reviews: "star-outline",
  win_back: "chatbubble-outline",
  create_package: "pricetag-outline",
};

export function ActionList({
  actions,
  onPress,
  emptyLabel,
}: {
  actions: InsightAction[];
  onPress: (action: InsightAction) => void;
  emptyLabel: string;
}) {
  const c = useThemeColors();
  const box = [styles.box, { backgroundColor: c.surfaceElevated, borderColor: c.inputBorder }];
  if (!actions.length) {
    return (
      <View style={[box, styles.row]}>
        <Icon name="checkmark-circle" size={22} color={c.successText} />
        <Text style={[typography.bodyMd, { color: c.text, flex: 1 }]}>{emptyLabel}</Text>
      </View>
    );
  }
  return (
    <View style={box}>
      {actions.map((a, i) => (
        <Pressable
          key={a.id}
          onPress={() => onPress(a)}
          accessibilityRole="button"
          accessibilityLabel={`${a.title}. ${a.button}`}
          style={({ pressed }) => [
            styles.row,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.inputBorder },
            pressed && { opacity: 0.6 },
          ]}
        >
          <View style={[styles.icon, { backgroundColor: a.tone === "urgent" ? c.warningSubtle : c.brandAccentSubtle }]}>
            <Icon name={ICONS[a.id] ?? "bulb-outline"} size={18} color={a.tone === "urgent" ? c.warningText : c.brandAccent} />
          </View>
          <Text style={[typography.bodyMd, { color: c.text, flex: 1 }]}>{a.title}</Text>
          <Icon name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.smd, paddingVertical: space.smd, minHeight: 56 },
  icon: { width: 36, height: 36, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
});
