import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, useThemeColors } from "../../theme";

type Props = {
  active: boolean;
  children: React.ReactNode;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
};

/**
 * Online presence chrome for expert tiles/cards.
 * Thicker green border only — no green fill / blink (was too loud in listings).
 */
export function OnlinePulseBorder({
  active,
  children,
  borderRadius = radii.lg,
  style,
  innerStyle,
}: Props) {
  const c = useThemeColors();

  if (!active) {
    return <View style={style}>{children}</View>;
  }

  return (
    <View
      style={[
        styles.outer,
        style,
        {
          borderRadius,
          borderColor: c.success,
        },
      ]}
    >
      <View style={[styles.inner, innerStyle, { borderRadius: Math.max(0, borderRadius - 3) }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderWidth: 3,
    backgroundColor: "transparent",
    overflow: "hidden",
  },
  inner: {
    overflow: "hidden",
    backgroundColor: "transparent",
  },
});
