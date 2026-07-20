import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { FadeInView } from "../../lib/motion/FadeInView";
import { durations, easings } from "../../theme/motion";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";

type Props = {
  step: number;
  total: number;
  label?: string;
};

/**
 * Compact progress fill for multi-step setup flows (onboarding / trainer profile).
 */
export function SetupStepProgress({ step, total, label }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const widthSv = useSharedValue(0);
  const trackW = useSharedValue(0);
  const ratio = Math.min(1, Math.max(0, step / Math.max(total, 1)));

  useEffect(() => {
    const next = trackW.value * ratio;
    widthSv.value = reduceMotion
      ? next
      : withTiming(next, { duration: durations.slow, easing: easings.decelerate });
  }, [ratio, reduceMotion, trackW, widthSv]);

  const fillStyle = useAnimatedStyle(() => ({ width: widthSv.value }));

  return (
    <FadeInView style={styles.wrap}>
      <View style={styles.row}>
        <Text style={[styles.meta, { color: c.brand }]}>
          {label ?? `Step ${step} of ${total}`}
        </Text>
      </View>
      <View
        style={[styles.track, { backgroundColor: c.neutral200 }]}
        onLayout={(e) => {
          trackW.value = e.nativeEvent.layout.width;
          widthSv.value = e.nativeEvent.layout.width * ratio;
        }}
      >
        <Animated.View style={[styles.fill, { backgroundColor: c.brand }, fillStyle]} />
      </View>
    </FadeInView>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      wrap: { marginBottom: space.md, gap: space.xs },
      row: { flexDirection: "row", justifyContent: "space-between" },
      meta: {
        ...typography.label,
        textTransform: "uppercase",
        letterSpacing: 0.5,
        fontWeight: "700",
      },
      track: {
        height: 4,
        borderRadius: radii.pill,
        overflow: "hidden",
      },
      fill: {
        height: "100%",
        borderRadius: radii.pill,
      },
    })
  );
}
