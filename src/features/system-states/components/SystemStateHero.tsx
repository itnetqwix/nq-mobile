import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet } from "react-native";
import { space, useThemeColors, useThemedStyles } from "../../../theme";
import type { SystemStatePreset } from "../presets/types";
import { Icon } from "@/components/ui";

type Props = {
  icon?: SystemStatePreset["icon"];
  variant?: SystemStatePreset["variant"];
  /** Soft pulse on the halo (used for offline warning). */
  pulse?: boolean;
};

export function SystemStateHero({
  icon = "alert-circle-outline",
  variant = "default",
  pulse = false,
}: Props) {
  const c = useThemeColors();
  const styles = useHeroStyles(variant);
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!pulse) {
      scale.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.08, duration: 900, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, scale]);

  const iconColor =
    variant === "success"
      ? c.success
      : variant === "danger"
        ? c.danger
        : variant === "warning"
          ? c.warning
          : c.brandAccent;

  return (
    <Animated.View style={[styles.halo, pulse ? { transform: [{ scale }] } : null]}>
      <Icon name={icon} size={44} color={iconColor} />
    </Animated.View>
  );
}

function useHeroStyles(variant: NonNullable<Props["variant"]>) {
  return useThemedStyles((palette) => {
    const halo =
      variant === "success"
        ? palette.successSubtle
        : variant === "danger"
          ? palette.dangerSubtle
          : variant === "warning"
            ? palette.warningSubtle
            : palette.brandAccentSubtle;

    return StyleSheet.create({
      halo: {
        width: 88,
        height: 88,
        borderRadius: 44,
        backgroundColor: halo,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: space.lg,
      },
    });
  });
}
