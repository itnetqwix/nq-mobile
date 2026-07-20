import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../lib/a11y/useReduceMotion";
import { durations } from "../theme/motion";

type IconProps = {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  size: number;
  focused: boolean;
};

/** Tab icon spring when focused. */
export function AnimatedTabIcon({ name, color, size, focused }: IconProps) {
  const reduceMotion = useReduceMotion();
  const focus = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      focus.value = focused ? 1 : 0;
      return;
    }
    focus.value = withSpring(focused ? 1 : 0, { damping: 14, stiffness: 220, mass: 0.6 });
  }, [focused, focus, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(focus.value, [0, 1], [1, 1.14]) }],
  }));

  return (
    <Animated.View style={style}>
      <Ionicons name={name} color={color} size={size} />
    </Animated.View>
  );
}

type LabelProps = {
  label: string;
  color: string;
  focused: boolean;
};

/** Label opacity crossfade with focus. */
export function AnimatedTabLabel({ label, color, focused }: LabelProps) {
  const reduceMotion = useReduceMotion();
  const focus = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      focus.value = focused ? 1 : 0;
      return;
    }
    focus.value = withTiming(focused ? 1 : 0, { duration: durations.fast });
  }, [focused, focus, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(focus.value, [0, 1], [0.72, 1]),
    transform: [{ translateY: interpolate(focus.value, [0, 1], [1, 0]) }],
  }));

  return (
    <Animated.Text
      style={[styles.label, { color }, style]}
      numberOfLines={1}
      allowFontScaling={false}
    >
      {label}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  label: {
    fontWeight: "600",
    fontSize: 11,
    textAlign: "center",
  },
});
