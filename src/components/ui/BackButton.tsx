import React from "react";
import { I18nManager, Pressable, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../lib/haptics";
import { layout, radii, useThemeColors } from "../../theme";
import { Icon } from "./Icon";

export type BackButtonProps = {
  onPress: () => void;
  accessibilityLabel?: string;
  /** Visible circle size; the touch target is always at least 44pt. */
  size?: number;
};

/**
 * The one back control for every top bar: soft circular surface, chevron that
 * mirrors in right-to-left languages, 44pt touch target, light haptic.
 */
export function BackButton({ onPress, accessibilityLabel, size = 40 }: BackButtonProps) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? t("common.back", { defaultValue: "Back" })}
      hitSlop={8}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: Math.min(radii.pill, size / 2), backgroundColor: c.surfaceElevated, borderColor: c.border },
        ]}
      >
        <Icon
          name="chevron-back"
          size={22}
          strokeWidth={2.2}
          color={c.text}
          style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}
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
