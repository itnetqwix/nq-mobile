/**
 * ListRow — settings/menu row with optional icon, subtitle, and adornment.
 * Used everywhere a tap routes to another screen.
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { haptics, type HapticKind } from "../../lib/haptics";
import { FONT_SEMIBOLD } from "../../theme/fonts";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon, type IconName } from "./Icon";

export type ListRowProps = {
  icon?: IconName;
  iconTint?: string;
  title: string;
  subtitle?: string;
  /** Render any custom adornment on the right (e.g. a switch). Defaults to a
   *  chevron when `onPress` is provided. */
  rightAdornment?: React.ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  /** Hide the trailing chevron even when `onPress` is set. */
  hideChevron?: boolean;
  accessibilityLabel?: string;
  /** Haptic on row tap. Defaults to `tap` when `onPress` is set; pass `none` to opt out. */
  haptic?: HapticKind | "none";
  /** Tighter row for dense settings lists. */
  density?: "default" | "compact";
};

export function ListRow({
  icon,
  iconTint,
  title,
  subtitle,
  rightAdornment,
  onPress,
  destructive,
  hideChevron,
  accessibilityLabel,
  haptic = "tap",
  density = "default",
}: ListRowProps) {
  const c = useThemeColors();
  const compact = density === "compact";
  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        minHeight: compact ? 40 : layout.minTapTarget,
        paddingHorizontal: space.md,
        paddingVertical: compact ? 6 : 10,
        gap: compact ? space.sm : space.md,
      },
      iconBox: {
        width: compact ? 28 : 36,
        height: compact ? 28 : 36,
        borderRadius: radii.sm,
        backgroundColor: colors.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      text: { flex: 1, gap: compact ? 0 : 2 },
      right: { marginLeft: "auto", flexShrink: 0 },
    })
  );

  const titleColor = destructive ? c.danger : c.text;
  const tint = iconTint ?? (destructive ? c.danger : c.brandNavy);
  const titleStyle = compact ? typography.bodySm : typography.subtitle;
  const subtitleStyle = compact ? typography.caption : typography.bodySm;

  const content = (
    <>
      {icon ? (
        <View style={[styles.iconBox, destructive && { backgroundColor: c.dangerSubtle }]}>
          <Icon name={icon} size={compact ? 16 : 20} color={tint} />
        </View>
      ) : null}
      <View style={[styles.text, { minWidth: 0 }]}>
        <Text
          style={[titleStyle, { color: titleColor, flexShrink: 1, fontWeight: compact ? "600" : undefined, ...(compact ? { fontFamily: FONT_SEMIBOLD } : null) }]}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[subtitleStyle, { color: c.textMuted, flexShrink: 1 }]}
            numberOfLines={compact ? 1 : 2}
            ellipsizeMode="tail"
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightAdornment ? (
        <View style={styles.right}>{rightAdornment}</View>
      ) : onPress && !hideChevron ? (
        <Icon name="chevron-forward" size={compact ? 14 : 16} color={c.textMuted} />
      ) : null}
    </>
  );

  if (onPress) {
    const handlePress = () => {
      if (haptic !== "none") haptics[haptic]();
      onPress();
    };
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        style={({ pressed }) => [
          styles.row,
          pressed && {
            backgroundColor: c.surface,
            transform: [{ scale: 0.985 }],
          },
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={styles.row}>{content}</View>;
}
