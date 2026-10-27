/**
 * Button
 * ─────────────────────────────────────────────────────────────────────────────
 * The single button primitive used across every screen. Variants align with
 * the design system tokens — `primary` for the dominant CTA, `secondary` for
 * neutral confirmations, `ghost` for tertiary actions, `danger` for
 * destructive flows, and `link` for inline text affordances.
 *
 * Sizes: `sm` (36px), `md` (44px — accessibility floor), `lg` (52px).
 */

import React from "react";
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { A11Y_MAX_FONT_SIZE_MULTIPLIER } from "../../lib/a11y";
import type { AppColors } from "../../theme";
import { haptics } from "../../lib/haptics";
import { durations, radii, space, typography, useThemeColors } from "../../theme";
import { Icon, type IconName } from "./Icon";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "link";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<PressableProps, "children"> & {
  label?: string;
  /** Legacy alias for `label`; kept so older screens keep compiling during
   *  the Phase 6c refactor sweep. */
  title?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Brief success checkmark after loading (pay / submit flows). */
  success?: boolean;
  leftIcon?: IconName;
  /** Overrides `leftIcon` when both are set — use for dynamic glyphs (e.g. calendar day). */
  leftIconElement?: React.ReactNode;
  rightIcon?: IconName;
  /** Full width by default — pass false to shrink to content. */
  fullWidth?: boolean;
  /**
   * Haptic feedback played on tap. Defaults to a light selection-style
   * "tap" for ghost/link/secondary buttons, a firmer "press" for the
   * primary CTA, and a warning thump for `danger`. Pass `"none"` to opt
   * out entirely.
   */
  haptic?: "auto" | "none" | "tap" | "press" | "impact" | "warning" | "error" | "success";
  style?: ViewStyle;
};

export function Button({
  label,
  title,
  variant = "primary",
  size = "md",
  loading,
  success,
  disabled,
  leftIcon,
  leftIconElement,
  rightIcon,
  fullWidth = true,
  haptic = "auto",
  onPress,
  style,
  ...rest
}: ButtonProps) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const pressScale = useSharedValue(1);
  const text = label ?? title ?? "";
  const isDisabled = !!disabled || !!loading || !!success;
  const palette = getVariantPalette(variant, c);
  const sizing = SIZE_MAP[size];
  const labelColor = palette.text;

  const handlePress = React.useCallback(
    (e: GestureResponderEvent) => {
      if (haptic !== "none" && !isDisabled) {
        const resolved =
          haptic === "auto"
            ? variant === "primary"
              ? "press"
              : variant === "danger"
                ? "warning"
                : "tap"
            : haptic;
        haptics[resolved]?.();
      }
      onPress?.(e);
    },
    [haptic, isDisabled, onPress, variant]
  );

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  // Layout styles (flex/width) must live on the Animated.View wrapper — the
  // Pressable is nested, so `style={{ flex: 1 }}` on Pressable alone collapses
  // to 0 width inside a row (trainer instant-lesson Accept/Decline vanished).
  const flatStyle = StyleSheet.flatten(style) as ViewStyle | undefined;
  const fillsParent =
    fullWidth ||
    flatStyle?.flex != null ||
    flatStyle?.flexGrow != null ||
    (flatStyle?.width != null && flatStyle.width !== undefined);

  return (
    <Animated.View
      style={[
        fullWidth && flatStyle?.flex == null && flatStyle?.width == null
          ? { alignSelf: "stretch" }
          : undefined,
        style,
        scaleStyle,
      ]}
    >
    <Pressable
      {...rest}
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={rest.accessibilityLabel ?? text}
      accessibilityState={{ disabled: isDisabled, busy: !!loading }}
      onPressIn={(e) => {
        if (!reduceMotion && !isDisabled) {
          pressScale.value = withSpring(0.97, {
            damping: 18,
            stiffness: 420,
            mass: 0.4,
          });
        }
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduceMotion) {
          pressScale.value = withTiming(1, { duration: durations.fast });
        }
        rest.onPressOut?.(e);
      }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: pressed ? palette.bgPressed : palette.bg,
          borderColor: palette.border,
          borderWidth: palette.border === "transparent" ? 0 : 1,
          height: sizing.height,
          borderRadius: sizing.radius,
          paddingHorizontal: sizing.padX,
          opacity: isDisabled ? 0.55 : 1,
          alignSelf: fillsParent ? "stretch" : "flex-start",
          width: fillsParent ? "100%" : undefined,
        },
      ]}
    >
      {success ? (
        <Animated.View entering={reduceMotion ? undefined : ZoomIn.springify().damping(12)}>
          <Icon name="checkmark-circle" size={sizing.iconSize + 4} color={labelColor} />
        </Animated.View>
      ) : loading ? (
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(durations.fast)}>
          <ActivityIndicator color={labelColor} />
        </Animated.View>
      ) : (
        <View style={styles.content}>
          {leftIconElement ? (
            <View style={{ marginRight: 6 }}>{leftIconElement}</View>
          ) : leftIcon ? (
            <Icon
              name={leftIcon}
              size={sizing.iconSize}
              color={labelColor}
              style={{ marginRight: 6 }}
            />
          ) : null}
          <Text
            style={[
              typography.button,
              { color: labelColor, fontSize: sizing.fontSize },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={A11Y_MAX_FONT_SIZE_MULTIPLIER}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {text}
          </Text>
          {rightIcon ? (
            <Icon
              name={rightIcon}
              size={sizing.iconSize}
              color={labelColor}
              style={{ marginLeft: 6 }}
            />
          ) : null}
        </View>
      )}
    </Pressable>
    </Animated.View>
  );
}

function getVariantPalette(variant: ButtonVariant, c: AppColors) {
  switch (variant) {
    case "secondary":
      return {
        bg: c.brandSubtle,
        bgPressed: c.surfaceMuted,
        border: "transparent",
        text: c.brand,
      };
    case "ghost":
      return {
        bg: "transparent",
        bgPressed: c.surface,
        border: c.border,
        text: c.text,
      };
    case "danger":
      return {
        bg: c.danger,
        bgPressed: c.danger,
        border: "transparent",
        text: c.dangerTextOn,
      };
    case "link":
      return {
        bg: "transparent",
        bgPressed: "transparent",
        border: "transparent",
        text: c.brandAccent,
      };
    case "primary":
    default:
      return {
        bg: c.brand,
        bgPressed: c.brandPressed,
        border: "transparent",
        text: c.brandTextOn,
      };
  }
}

const SIZE_MAP: Record<
  ButtonSize,
  { height: number; padX: number; fontSize: number; iconSize: number; radius: number }
> = {
  sm: { height: 36, padX: space.md, fontSize: 13, iconSize: 16, radius: radii.md },
  md: { height: 44, padX: space.md, fontSize: 15, iconSize: 18, radius: radii.lg },
  lg: { height: 52, padX: space.lg, fontSize: 16, iconSize: 20, radius: radii.lg },
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  content: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
});
