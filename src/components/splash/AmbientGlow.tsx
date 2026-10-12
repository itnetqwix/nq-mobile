import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";

type BlobProps = {
  size: number;
  color: string;
  opacity: number;
  /** Where the blob sits, as a fraction of the screen (0..1), so it scales with any phone. */
  x: number;
  y: number;
  /** Drift distance and period; different values keep the blobs from moving in lockstep. */
  drift: number;
  periodMs: number;
  phase?: 1 | -1;
  animate: boolean;
};

function Blob({ size, color, opacity, x, y, drift, periodMs, phase = 1, animate }: BlobProps) {
  const t = useSharedValue(0);

  useEffect(() => {
    if (!animate) {
      t.value = 0;
      return;
    }
    t.value = withRepeat(
      withTiming(1, { duration: periodMs, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
  }, [animate, periodMs, t]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: phase * drift * (t.value - 0.5) },
      { translateY: -phase * drift * 0.7 * (t.value - 0.5) },
      { scale: 1 + 0.06 * t.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.blob,
        { width: size, height: size, left: `${x * 100}%`, top: `${y * 100}%`, marginLeft: -size / 2, marginTop: -size / 2 },
        style,
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="g" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={opacity} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#g)" />
      </Svg>
    </Animated.View>
  );
}

type Props = {
  /** Glow colour (brand accent). */
  color: string;
  /** Peak opacity of each glow. Keep low on screens that carry forms. */
  intensity?: number;
};

/**
 * Soft brand glows that drift slowly behind content (splash, auth). Pure SVG gradients, so there is no
 * native dependency, and it stays still when the user has Reduce Motion on.
 */
export function AmbientGlow({ color, intensity = 0.28 }: Props) {
  const reduceMotion = useReduceMotion();
  const animate = !reduceMotion;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Blob size={520} color={color} opacity={intensity} x={0.05} y={0.08} drift={46} periodMs={9000} animate={animate} />
      <Blob size={460} color={color} opacity={intensity * 0.8} x={0.98} y={0.92} drift={52} periodMs={11000} phase={-1} animate={animate} />
      <Blob size={300} color={color} opacity={intensity * 0.55} x={0.9} y={0.18} drift={30} periodMs={7500} animate={animate} />
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { position: "absolute" },
});
