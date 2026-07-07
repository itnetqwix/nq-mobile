import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, useThemeColors } from "../../theme";

const GREEN_LIGHT = "#4ade80";
const GREEN_DARK = "#166534";

type Props = {
  active: boolean;
  children: React.ReactNode;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
};

/** Pulsing green outer ring + soft background glow for online trainers / coaches. */
export function OnlinePulseBorder({
  active,
  children,
  borderRadius = radii.lg,
  style,
  innerStyle,
}: Props) {
  const pulse = useRef(new Animated.Value(0)).current;
  const c = useThemeColors();

  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  if (!active) {
    return <View style={style}>{children}</View>;
  }

  const borderColor = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [GREEN_LIGHT, GREEN_DARK],
  });

  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.15, 0.35],
  });

  const backgroundColor = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: c.isDark ? ["#0a2012", "#12331b"] : ["#dcfce7", "#bbf7d0"],
  });

  return (
    <Animated.View
      style={[
        styles.outer,
        style,
        {
          borderRadius,
          borderColor,
          backgroundColor,
          shadowOpacity: glowOpacity,
        },
      ]}
    >
      <View style={[styles.inner, innerStyle, { borderRadius: Math.max(0, borderRadius - 2) }]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderWidth: 2,
    shadowColor: GREEN_DARK,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 8,
    elevation: 2,
  },
  inner: {
    overflow: "hidden",
    backgroundColor: "transparent",
  },
});
