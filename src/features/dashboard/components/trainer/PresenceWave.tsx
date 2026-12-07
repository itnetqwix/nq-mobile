import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useReduceMotion } from "../../../../lib/a11y/useReduceMotion";
import { useThemeColors } from "../../../../theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Slow in, slow out, like a tide. */
export const WAVE_MOTION = { duration: 2200, easing: Easing.inOut(Easing.sin) };
/** Depth of the swell. */
const WAVE_H = 34;
/** Faint copies running just ahead of the solid water, to soften its edge. Deepest first. */
const EDGES = [
  { lead: 35, opacity: 0.12 },
  { lead: 28, opacity: 0.2 },
  { lead: 21, opacity: 0.3 },
  { lead: 14, opacity: 0.45 },
  { lead: 7, opacity: 0.65 },
  { lead: 0, opacity: 1 },
] as const;

/** 0 offline → 1 online, on the wave's timing. */
export function usePresenceProgress(online: boolean): SharedValue<number> {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(online ? 1 : 0);
  useEffect(() => {
    progress.value = reduceMotion ? (online ? 1 : 0) : withTiming(online ? 1 : 0, WAVE_MOTION);
  }, [online, reduceMotion, progress]);
  return progress;
}

/** Water from the top of the box down to a wavy edge. One closed curve, so no seams. */
function WaveEdge({
  fill,
  lead,
  opacity,
  poured,
  width: w,
  height: h,
}: {
  fill: string;
  lead: number;
  opacity: number;
  poured: SharedValue<number>;
  width: number;
  height: number;
}) {
  const animatedProps = useAnimatedProps(() => {
    // 0: entirely above the box. 1: edge entirely below it.
    const base = -WAVE_H - 40 + poured.value * (h + 2 * WAVE_H + 40) + lead;
    const shift = -0.9 * w * poured.value;
    const amp = WAVE_H / 2;
    let d = `M${shift} ${-WAVE_H * 3}H${shift + 2 * w}V${base}`;
    for (let i = 1; i >= 0; i--) {
      const x = shift + i * w;
      d += `C${x + w * 0.82} ${base + amp} ${x + w * 0.68} ${base + amp} ${x + w * 0.5} ${base}`;
      d += `C${x + w * 0.32} ${base - amp} ${x + w * 0.18} ${base - amp} ${x} ${base}`;
    }
    return { d: `${d}Z` };
  }, [w, h, lead]);
  return <AnimatedPath animatedProps={animatedProps} fill={fill} fillOpacity={opacity} />;
}

/** One colour of water, blending into the page colour towards the bottom. */
function Pour({
  id,
  poured,
  from,
  to,
  width,
  height,
  onTop,
}: {
  id: string;
  poured: SharedValue<number>;
  from: string;
  to: string;
  width: number;
  height: number;
  onTop: boolean;
}) {
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: onTop ? 1 : 0 }]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={from} />
            <Stop offset="0.45" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        {EDGES.map((e) => (
          <WaveEdge
            key={e.lead}
            fill={`url(#${id})`}
            lead={e.lead}
            opacity={e.opacity}
            poured={poured}
            width={width}
            height={height}
          />
        ))}
      </Svg>
    </View>
  );
}

/**
 * Background of the trainer's profile box. The new state always pours down over
 * the old one: green when going online, soft grey when going offline.
 */
export function PresenceWave({ online }: { online: boolean }) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const green = useSharedValue(online ? 1 : 0);
  const calm = useSharedValue(online ? 0 : 1);
  const [top, setTop] = useState(online);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (online === top) return;
    const incoming = online ? green : calm;
    // Empty it before it is raised, so it never flashes in place.
    incoming.value = reduceMotion ? 1 : 0;
    if (!reduceMotion) incoming.value = withTiming(1, WAVE_MOTION);
    setTop(online);
  }, [online, top, reduceMotion, green, calm]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.clip]}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
    >
      {width > 0 ? (
        <>
          <Pour id="presenceOn" poured={green} from={c.successSubtle} to={c.background} width={width} height={height} onTop={top} />
          <Pour id="presenceOff" poured={calm} from={c.surfaceMuted} to={c.background} width={width} height={height} onTop={!top} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
