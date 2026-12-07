import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../../components/ui/Icon";
import { HelpBubble } from "../../../components/ui/HelpBubble";
import { radii, space, typography, useThemeColors } from "../../../theme";

type Props = {
  title?: string;
  /** Plain-language "what is this number". */
  help?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
};

/** One card answers one question: title, the figure, and at most one action. */
export function InsightCard({ title, help, actionLabel, onAction, children }: Props) {
  const c = useThemeColors();
  return (
    <View style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.inputBorder }]}>
      {title ? (
        <View style={styles.head}>
          <Text style={[typography.subtitle, { color: c.textHeading, flex: 1 }]} accessibilityRole="header">
            {title}
          </Text>
          {help ? <HelpBubble topic={title}>{help}</HelpBubble> : null}
        </View>
      ) : null}
      {children}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { borderTopColor: c.inputBorder }, pressed && styles.pressed]}
        >
          <Text style={[typography.label, { color: c.brandAccent, flex: 1 }]}>{actionLabel}</Text>
          <Icon name="chevron-forward" size={16} color={c.brandAccent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Group heading: Money, To do, Performance. */
export function InsightGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useThemeColors();
  return (
    <View style={styles.group}>
      <Text style={[typography.titleSm, { color: c.textHeading }]} accessibilityRole="header">{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.smd },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  action: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginBottom: -space.smd,
  },
  pressed: { opacity: 0.6 },
  group: { gap: space.smd },
});
