/**
 * Small NetQwix voice badge for the top-right corner of a video tile.
 * Bars move only while the person is speaking; when quiet it renders nothing.
 */

import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { isActivelySpeaking } from "../speakingLevels";

type Props = {
  level: number;
  /** Distance from the tile's right edge (PiP leaves room for its hide button). */
  insetRight?: number;
  insetTop?: number;
  size?: number;
};

const BAR_COUNT = 5;
const DELAYS = [0, 180, 80, 260, 120];

export function SpeakingWave({
  level,
  insetRight = 8,
  insetTop = 8,
  size = 26,
}: Props) {
  const active = isActivelySpeaking(level);
  const bars = useRef(
    Array.from({ length: BAR_COUNT }, () => new Animated.Value(0))
  ).current;

  useEffect(() => {
    if (!active) {
      bars.forEach((v) => {
        v.stopAnimation();
        v.setValue(0);
      });
      return;
    }
    const loops = bars.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(DELAYS[i]),
          Animated.timing(v, {
            toValue: 1,
            duration: 380,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 380,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, bars]);

  if (!active) return null;

  const maxH = size * 0.55;
  const minH = size * 0.15;
  return (
    <View
      pointerEvents="none"
      accessibilityRole="image"
      accessibilityLabel="Speaking"
      style={[
        styles.badge,
        {
          top: insetTop,
          right: insetRight,
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      {bars.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              width: Math.max(2, size * 0.1),
              height: v.interpolate({
                inputRange: [0, 1],
                outputRange: [minH, maxH],
              }),
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    zIndex: 9,
    elevation: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    backgroundColor: "#f17013",
  },
  bar: {
    borderRadius: 2,
    backgroundColor: "#ffffff",
  },
});
