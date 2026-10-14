import React, { useId } from "react";
import { type StyleProp, type ViewStyle, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";

type Props = {
  size?: number;
  /** Thin white ring so the mark stays visible on the navy brand header. */
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Zizzy, the in-app assistant. Original vector mark (blue disc, white "Z", gold spark); the same
 * geometry lives in `assets/zizzy_mark.svg` for design hand-off. To swap in a different logo,
 * replace this one component.
 */
export function ZizzyMark({ size = 36, ring = false, style }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const bg = `zg${uid}`;
  const spark = `zs${uid}`;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Zizzy"
      style={[
        { width: size, height: size },
        ring && {
          borderRadius: size / 2,
          borderWidth: Math.max(1.5, size / 24),
          borderColor: "rgba(255,255,255,0.9)",
        },
        style,
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={bg} x1="12" y1="6" x2="88" y2="96" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#4db6ff" />
            <Stop offset="0.55" stopColor="#1976d2" />
            <Stop offset="1" stopColor="#0a1f8f" />
          </LinearGradient>
          <LinearGradient id={spark} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fff3b0" />
            <Stop offset="1" stopColor="#ffc83d" />
          </LinearGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill={`url(#${bg})`} />
        <Path
          d="M31 36 H66 L33 66 H69"
          fill="none"
          stroke="#ffffff"
          strokeWidth={10}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path d="M76 12 L79 22 L89 25 L79 28 L76 38 L73 28 L63 25 L73 22 Z" fill={`url(#${spark})`} />
      </Svg>
    </View>
  );
}
