import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../../components/ui/Icon";
import { radii, space, typography, useThemeColors } from "../../../theme";

/** Full-width range selector; locked ranges show a lock and still respond. */
export function RangeBar({
  options,
  value,
  onChange,
}: {
  options: Array<{ key: number; label: string; locked: boolean; /** Spoken label; defaults to `label`. */ a11yLabel?: string }>;
  value: number;
  onChange: (key: number) => void;
}) {
  const c = useThemeColors();
  return (
    <View style={[styles.bar, { backgroundColor: c.surfaceElevated, borderColor: c.inputBorder }]}>
      {options.map((o) => {
        const active = o.key === value;
        const color = active ? c.brandTextOn : c.textMuted;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.a11yLabel ?? o.label}
            style={[styles.item, active && { backgroundColor: c.brandHero }]}
          >
            <Text style={[typography.label, { color }]}>{o.label}</Text>
            {o.locked ? <Icon name="lock-closed" size={13} color={color} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.md, padding: space.xxs },
  item: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xxs,
    minHeight: 34,
    borderRadius: radii.sm,
  },
});
