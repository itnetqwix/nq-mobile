import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { durations, radii, useThemeColors } from "../../theme";

type Props = {
  /** 0–100. */
  pct: number;
  /** Bar colour; defaults to the brand navy. */
  color?: string;
  height?: number;
};

/** Progress meter whose fill eases to its value on mount and whenever `pct` changes. */
export function UsageBar({ pct, color, height = 10 }: Props) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    // Any real usage gets a visible sliver so a small-but-nonzero bar never reads as "empty".
    const target = pct > 0 ? Math.max(3, Math.min(100, pct)) : 0;
    progress.value = reduceMotion
      ? target
      : withTiming(target, { duration: durations.slow * 2, easing: Easing.out(Easing.cubic) });
  }, [pct, reduceMotion, progress]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value}%` }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[styles.track, { height, backgroundColor: c.surfaceMuted }]}
    >
      <Animated.View style={[styles.fill, { backgroundColor: color ?? c.brandNavy }, fillStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: radii.pill, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radii.pill },
});
