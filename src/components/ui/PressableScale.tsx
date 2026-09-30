import React from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { haptics, type HapticKind } from "../../lib/haptics";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  /** Scale while pressed (default 0.97). */
  pressedScale?: number;
  /** Haptic fired on press (default `tap`). */
  haptic?: HapticKind;
};

/**
 * Drop-in `Pressable` for rows, cards and chips: springs down on press and
 * fires a light haptic, matching the feel of the shared `Button`.
 */
export function PressableScale({
  style,
  pressedScale = 0.97,
  haptic = "tap",
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: PressableScaleProps) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const spring = { damping: 18, stiffness: 420, mass: 0.6 };

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      style={[style, animatedStyle]}
      onPressIn={(e) => {
        if (!reduceMotion && !disabled) scale.value = withSpring(pressedScale, spring);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, spring);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic !== "none") haptics[haptic]();
        onPress?.(e);
      }}
    />
  );
}
