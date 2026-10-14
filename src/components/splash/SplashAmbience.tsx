import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { SPLASH_ACCENT } from "./splashConstants";
import { FLASH_MS, T_SNAP } from "./splashMotion";

const SPOT = 460;
const DUST_COLORS = ["#FFC94D", SPLASH_ACCENT, "#E8503A", "#7FB7F5"] as const;

type Dust = { x: number; y: number; size: number; rise: number; period: number; delay: number; tone: number; alpha: number };

/** Hand-placed so the field looks scattered but reads the same on every launch and phone. x/y are screen fractions. */
const DUST: Dust[] = [
  { x: 0.12, y: 0.18, size: 5, rise: 16, period: 5200, delay: 0, tone: 0, alpha: 0.55 },
  { x: 0.82, y: 0.14, size: 4, rise: 12, period: 6100, delay: 400, tone: 1, alpha: 0.45 },
  { x: 0.26, y: 0.34, size: 3, rise: 10, period: 4700, delay: 800, tone: 3, alpha: 0.5 },
  { x: 0.9, y: 0.4, size: 6, rise: 18, period: 6900, delay: 200, tone: 0, alpha: 0.4 },
  { x: 0.08, y: 0.62, size: 4, rise: 14, period: 5600, delay: 600, tone: 2, alpha: 0.35 },
  { x: 0.74, y: 0.7, size: 5, rise: 16, period: 6400, delay: 1000, tone: 3, alpha: 0.5 },
  { x: 0.34, y: 0.82, size: 3, rise: 10, period: 4900, delay: 300, tone: 1, alpha: 0.45 },
  { x: 0.58, y: 0.9, size: 4, rise: 12, period: 5800, delay: 700, tone: 0, alpha: 0.4 },
];

function DustMote({ spec, active }: { spec: Dust; active: boolean }) {
  const t = useSharedValue(0);
  const appear = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(t);
      return;
    }
    appear.value = withDelay(spec.delay, withTiming(1, { duration: 900 }));
    t.value = withDelay(
      spec.delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: spec.period / 2, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: spec.period / 2, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      )
    );
  }, [active, spec, t, appear]);

  const style = useAnimatedStyle(() => ({
    opacity: appear.value * spec.alpha * interpolate(t.value, [0, 0.5, 1], [0.55, 1, 0.55]),
    transform: [{ translateY: -spec.rise * t.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.mote,
        {
          left: `${spec.x * 100}%`,
          top: `${spec.y * 100}%`,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size,
          backgroundColor: DUST_COLORS[spec.tone % DUST_COLORS.length],
        },
        style,
      ]}
    />
  );
}

/** Warm light behind the logo; swells once on the snap, then rests. Static SVG, animated by opacity/scale only. */
function Spotlight({ animated }: { animated: boolean }) {
  const swell = useSharedValue(0);

  useEffect(() => {
    if (!animated) return;
    swell.value = withDelay(T_SNAP, withTiming(1, { duration: FLASH_MS * 1.4, easing: Easing.out(Easing.cubic) }));
  }, [animated, swell]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.35 * Math.sin(Math.PI * Math.min(1, swell.value)),
    transform: [{ scale: 1 + 0.12 * Math.sin(Math.PI * Math.min(1, swell.value)) }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.spot, style]}>
      <Svg width={SPOT} height={SPOT}>
        <Defs>
          <RadialGradient id="splashSpot" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.9} />
            <Stop offset="45%" stopColor="#FFFFFF" stopOpacity={0.35} />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={SPOT / 2} cy={SPOT / 2} r={SPOT / 2} fill="url(#splashSpot)" />
      </Svg>
    </Animated.View>
  );
}

type Props = {
  /** Play the entrance (spotlight swell on the snap, dust fading in). */
  animated: boolean;
  /** Freeze all looping motion — set while the app mounts underneath. */
  calm: boolean;
};

/** Light + stardust that sit between the backdrop and the logo. Everything here is UI-thread transform/opacity. */
export function SplashAmbience({ animated, calm }: Props) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.spotAnchor}>
        <Spotlight animated={animated} />
      </View>
      {DUST.map((spec, i) => (
        <DustMote key={i} spec={spec} active={!calm} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  spotAnchor: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  spot: { position: "absolute", width: SPOT, height: SPOT },
  mote: { position: "absolute" },
});
