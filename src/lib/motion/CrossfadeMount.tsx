import React from "react";
import { StyleProp, ViewStyle } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useReduceMotion } from "../a11y/useReduceMotion";
import { durations } from "../../theme/motion";

type Props = {
  /** When true, show `children`; otherwise show `placeholder`. */
  ready: boolean;
  placeholder: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Crossfade skeleton placeholders into real content. */
export function CrossfadeMount({ ready, placeholder, children, style }: Props) {
  const reduceMotion = useReduceMotion();
  if (reduceMotion) {
    return <Animated.View style={style}>{ready ? children : placeholder}</Animated.View>;
  }
  if (!ready) {
    return (
      <Animated.View exiting={FadeOut.duration(durations.fast)} style={style}>
        {placeholder}
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(durations.base)} style={style}>
      {children}
    </Animated.View>
  );
}
