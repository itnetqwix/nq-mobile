import React, { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { BrandBootScreen } from "./BrandBootScreen";
import { SPLASH_EXIT_ANIMATION_MS } from "./splashConstants";

type Props = {
  /** When true, fades out before revealing the app shell. */
  exiting?: boolean;
  /** Overrides the default status copy, e.g. to reflect the current boot phase. */
  message?: string;
};

export function AppSplashScreen({ exiting = false, message }: Props) {
  const exit = useSharedValue(0);

  useEffect(() => {
    if (!exiting) return;
    exit.value = withTiming(1, {
      duration: SPLASH_EXIT_ANIMATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [exiting, exit]);

  const rootStyle = useAnimatedStyle(() => ({
    opacity: interpolate(exit.value, [0, 1], [1, 0]),
    transform: [
      { scale: interpolate(exit.value, [0, 1], [1, 1.05]) },
      { translateY: interpolate(exit.value, [0, 1], [0, -10]) },
    ],
  }));

  return (
    <Animated.View style={[styles.root, rootStyle]}>
      <BrandBootScreen message={message} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
