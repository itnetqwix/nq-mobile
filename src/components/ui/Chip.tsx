import React from "react";
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, space, useThemeColors, useThemedStyles } from "../../theme";
import { AppText } from "./AppText";
import { Icon, type IconName } from "./Icon";
import { PressableScale } from "./PressableScale";

export type ChipProps = {
  label: string;
  selected?: boolean;
  icon?: IconName;
  /** Small trailing count, e.g. number of matches. */
  count?: number;
  onPress?: () => void;
  disabled?: boolean;
  /** `radio` / `checkbox` for filter groups; defaults to `button`. */
  accessibilityRole?: "button" | "radio" | "checkbox";
  style?: StyleProp<ViewStyle>;
};

/** Selectable filter chip. Filled when selected, outlined when idle. */
export function Chip({
  label,
  selected,
  icon,
  count,
  onPress,
  disabled,
  accessibilityRole = "button",
  style,
}: ChipProps) {
  const c = useThemeColors();
  const styles = useThemedStyles((p) =>
    StyleSheet.create({
      chip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 36,
        paddingHorizontal: space.smd,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      idle: { backgroundColor: p.surfaceElevated, borderColor: p.border },
      active: { backgroundColor: p.brand, borderColor: p.brand },
      disabled: { opacity: 0.5 },
    })
  );
  const fg = selected ? c.brandTextOn : c.textSecondary;

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic="select"
      pressedScale={0.95}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={label}
      accessibilityState={
        accessibilityRole === "checkbox"
          ? { checked: Boolean(selected), disabled: Boolean(disabled) }
          : { selected: Boolean(selected), disabled: Boolean(disabled) }
      }
      style={[styles.chip, selected ? styles.active : styles.idle, disabled && styles.disabled, style]}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <AppText variant={selected ? "captionStrong" : "caption"} numberOfLines={1} style={{ color: fg }}>
        {label}
      </AppText>
      {count != null ? (
        <AppText variant="micro" style={{ color: fg, opacity: 0.8 }}>
          {count}
        </AppText>
      ) : null}
    </PressableScale>
  );
}

export type ChipRowItem = { id: string; label: string; icon?: IconName; count?: number };

export type ChipRowProps = {
  items: ChipRowItem[];
  /** Selected id, or null for none. */
  selectedId: string | null;
  /** Called with the tapped id; tapping the selected chip calls with null. */
  onSelect: (id: string | null) => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/** Horizontally scrolling single-select row of {@link Chip}s. */
export function ChipRow({ items, selectedId, onSelect, contentContainerStyle }: ChipRowProps) {
  return (
    <View>
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        contentContainerStyle={[rowStyles.strip, contentContainerStyle]}
      >
        {items.map((item) => (
          <Chip
            key={item.id}
            label={item.label}
            icon={item.icon}
            count={item.count}
            selected={selectedId === item.id}
            onPress={() => onSelect(selectedId === item.id ? null : item.id)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const rowStyles = StyleSheet.create({
  strip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
    alignItems: "center",
  },
});
