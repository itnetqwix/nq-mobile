import React, { useEffect } from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useReduceMotion } from "../a11y/useReduceMotion";
import { durations } from "../../theme/motion";

type Props = {
  percent: number;
  trackStyle?: StyleProp<ViewStyle>;
  fillStyle?: StyleProp<ViewStyle>;
};

/** Width morph for upload / progress bars. */
export function AnimatedProgressBar({ percent, trackStyle, fillStyle }: Props) {
  const reduceMotion = useReduceMotion();
  const width = useSharedValue(Math.max(0, Math.min(100, percent)));

  useEffect(() => {
    const next = Math.max(0, Math.min(100, percent));
    width.value = reduceMotion ? next : withTiming(next, { duration: durations.fast });
  }, [percent, reduceMotion, width]);

  const fillAnim = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  return (
    <View style={trackStyle}>
      <Animated.View style={[fillStyle, fillAnim]} />
    </View>
  );
}
