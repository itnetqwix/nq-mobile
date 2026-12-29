import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../../components/ui/Icon";
import { radii, space, typography, useThemeColors } from "../../../theme";

/** Which plan you are on and what it adds here. */
export function PlanBanner({
  title,
  detail,
  actionLabel,
  actionA11yLabel,
  onAction,
}: {
  title: string;
  detail: string;
  actionLabel?: string;
  /** Spoken name of the action, e.g. "Upgrade to Pro". */
  actionA11yLabel?: string;
  onAction?: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      onPress={onAction}
      disabled={!onAction}
      accessibilityRole={onAction ? "button" : undefined}
      accessibilityLabel={[title, detail, onAction ? actionA11yLabel ?? actionLabel : null].filter(Boolean).join(". ")}
      style={({ pressed }) => [styles.box, { backgroundColor: c.brandHero }, pressed && { opacity: 0.9 }]}
    >
      <Icon name="sparkles-outline" size={20} color={c.brandTextOn} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.subtitle, { color: c.brandTextOn }]}>{title}</Text>
        <Text style={[typography.caption, { color: c.brandTextOn, opacity: 0.82 }]}>{detail}</Text>
      </View>
      {actionLabel && onAction ? <Text style={[typography.labelStrong, { color: c.brandTextOn }]}>{actionLabel}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: space.smd, borderRadius: radii.lg, padding: space.smd },
});
