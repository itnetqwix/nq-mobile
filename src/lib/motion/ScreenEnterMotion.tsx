import React from "react";
import { StyleProp, ViewStyle } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { useReduceMotion } from "../a11y/useReduceMotion";
import { durations } from "../../theme/motion";

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Vertical offset in px (home feature pushes use ~10). */
  offsetY?: number;
};

/**
 * Soft fade + slight upward settle for pushed screens.
 * ponytail: stack already fades; this only adds the 8–12px content slide.
 */
export function ScreenEnterMotion({ children, style, offsetY = 10 }: Props) {
  const reduceMotion = useReduceMotion();
  if (reduceMotion) {
    return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
  }
  return (
    <Animated.View
      entering={FadeInUp.duration(durations.base).distance(offsetY)}
      style={[{ flex: 1 }, style]}
    >
      {children}
    </Animated.View>
  );
}
