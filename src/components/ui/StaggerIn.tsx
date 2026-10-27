import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { durations } from "../../theme";

const MAX_STEPS = 8;
const STEP_MS = 50;

export type StaggerInProps = {
  /** Position in the sequence; later items start a little later (capped). */
  index?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

/**
 * Fades and slides its children up on mount, staggered by `index`. Renders a
 * plain `View` when the system asks for reduced motion.
 */
export function StaggerIn({ index = 0, style, children }: StaggerInProps) {
  const reduceMotion = useReduceMotion();
  if (reduceMotion) return <View style={style}>{children}</View>;
  return (
    <Animated.View
      style={style}
      entering={FadeInDown.delay(Math.min(index, MAX_STEPS) * STEP_MS).duration(durations.slow)}
    >
      {children}
    </Animated.View>
  );
}
