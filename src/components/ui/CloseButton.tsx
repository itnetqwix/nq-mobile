import React from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../lib/haptics";
import { layout, radii, useThemeColors } from "../../theme";
import { Icon } from "./Icon";

export type CloseButtonProps = {
  onPress: () => void;
  /** `close` shows an X (dialogs, sheets); `down` shows a chevron (page sheets). */
  variant?: "close" | "down";
  accessibilityLabel?: string;
  /** Visible circle size; the touch target is always at least 44pt. */
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Dismiss control for modals and sheets. Same circular surface as `BackButton`
 * so back and close read as one family.
 */
export function CloseButton({
  onPress,
  variant = "close",
  accessibilityLabel,
  size = 36,
  style,
}: CloseButtonProps) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? t("common.close", { defaultValue: "Close" })}
      hitSlop={8}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed, style]}
    >
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: Math.min(radii.pill, size / 2),
            backgroundColor: c.surfaceElevated,
            borderColor: c.border,
          },
        ]}
      >
        <Icon
          name={variant === "down" ? "chevron-down" : "close"}
          size={variant === "down" ? 20 : 18}
          strokeWidth={2.2}
          color={c.text}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: {
    minWidth: layout.minTapTarget,
    minHeight: layout.minTapTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
  circle: { alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth },
});
