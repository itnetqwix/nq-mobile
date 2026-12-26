/**
 * Meet/Zoom-style pulsing ring when a participant is speaking.
 * Renders nothing when level is silent — cheap for every tile.
 */

import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { isActivelySpeaking } from "../speakingLevels";
import { meetingTheme } from "../meetingTheme";

type Props = {
  level: number;
  /** Circle (avatar) vs rounded-rect (video tile). */
  shape?: "circle" | "rect";
  style?: StyleProp<ViewStyle>;
};

export function SpeakingRing({ level, shape = "rect", style }: Props) {
  const pulse = useRef(new Animated.Value(0)).current;
  const active = isActivelySpeaking(level);

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 420,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  if (!active) return null;

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06 + Math.min(0.08, level * 0.1)],
  });
  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0.95],
  });

  return (
    <View pointerEvents="none" style={[styles.host, style]}>
      <Animated.View
        style={[
          styles.ring,
          shape === "circle" ? styles.circle : styles.rect,
          { opacity, transform: [{ scale }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // These two used to spread `StyleSheet.absoluteFillObject`, which React Native 0.88 does not
  // export, so it added nothing. Removed to keep rendering unchanged. Positioning the ring over the
  // tile (`StyleSheet.absoluteFill`) changes what a live lesson shows: check on a device first.
  host: {
    zIndex: 8,
  },
  ring: {
    borderWidth: 3,
    borderColor: meetingTheme.success,
  },
  circle: {
    borderRadius: 999,
  },
  rect: {
    borderRadius: 10,
  },
});
