import React, { useEffect, useState } from "react";
import { StyleProp, Text, TextStyle, ViewStyle } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  ZoomIn,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../a11y/useReduceMotion";
import { durations, easings } from "../../theme/motion";

const MAX_STAGGER_MS = 240;
const STAGGER_STEP_MS = 40;

type FadeInViewProps = {
  children: React.ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
  direction?: "up" | "down" | "scale";
};

/** Subtle enter animation for lists and cards. */
export function FadeInView({
  children,
  index = 0,
  style,
  direction = "up",
}: FadeInViewProps) {
  const reduceMotion = useReduceMotion();
  const delay = Math.min(index * STAGGER_STEP_MS, MAX_STAGGER_MS);
  if (reduceMotion) {
    return <Animated.View style={style}>{children}</Animated.View>;
  }
  const entering =
    direction === "scale"
      ? ZoomIn.duration(durations.base).delay(delay).springify().damping(16)
      : direction === "down"
        ? FadeInDown.duration(durations.base).delay(delay)
        : FadeInUp.duration(durations.base).delay(delay);

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

type FadeInOpacityProps = {
  children: React.ReactNode;
  visible?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function FadeInOpacity({ children, visible = true, style }: FadeInOpacityProps) {
  const opacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, {
      duration: durations.fast,
      easing: easings.decelerate,
    });
  }, [opacity, visible]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/** Unread / notification badge pop. */
export function PopBadge({
  children,
  active,
  style,
}: {
  children: React.ReactNode;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      scale.value = active ? 1 : 0;
      return;
    }
    scale.value = active
      ? withSpring(1, { damping: 12, stiffness: 260, mass: 0.5 })
      : withTiming(0, { duration: durations.fast });
  }, [active, reduceMotion, scale]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: scale.value,
  }));

  if (!active && reduceMotion) return null;

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** Slide-down enter / slide-up exit for banners. */
export function SlideBanner({
  visible,
  children,
  style,
  urgent,
}: {
  visible: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  urgent?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(visible ? 1 : 0);
  const shake = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: reduceMotion ? 0 : durations.base,
      easing: easings.decelerate,
    });
    if (visible && urgent && !reduceMotion) {
      shake.value = withSequence(
        withTiming(1, { duration: 40 }),
        withRepeat(withTiming(-1, { duration: 50 }), 4, true),
        withTiming(0, { duration: 40 })
      );
    } else {
      shake.value = 0;
    }
  }, [progress, reduceMotion, shake, urgent, visible]);

  const anim = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [-16, 0]) },
      { translateX: shake.value * 4 },
    ],
  }));

  if (!visible && reduceMotion) return null;

  return (
    <Animated.View style={[style, anim]} pointerEvents={visible ? "box-none" : "none"}>
      {children}
    </Animated.View>
  );
}

/** Wallet / points amount count-up. */
export function CountUpText({
  value,
  style,
  prefix = "",
  suffix = "",
  decimals = 0,
  durationMs = 520,
}: {
  value: number;
  style?: StyleProp<TextStyle>;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
}) {
  const reduceMotion = useReduceMotion();
  const [display, setDisplay] = useState(reduceMotion ? value : 0);

  useEffect(() => {
    if (reduceMotion || !Number.isFinite(value)) {
      setDisplay(value);
      return;
    }
    const start = display;
    const delta = value - start;
    if (Math.abs(delta) < 0.001) {
      setDisplay(value);
      return;
    }
    const t0 = Date.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(start + delta * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // ponytail: restart only when target changes, not every display frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduceMotion, durationMs]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : String(Math.round(display));

  return (
    <Text style={style}>
      {prefix}
      {formatted}
      {suffix}
    </Text>
  );
}

/** Soft connected check pulse. */
export function ConnectedPulse({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(0.9);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    opacity.value = withTiming(1, { duration: durations.fast });
    scale.value = withSequence(
      withSpring(1.12, { damping: 10, stiffness: 180 }),
      withSpring(1, { damping: 14, stiffness: 200 })
    );
  }, [opacity, reduceMotion, scale]);

  const anim = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** 1–2s success check + confetti-lite particles. */
export function SuccessBurst({
  visible,
  label,
  onDone,
}: {
  visible: boolean;
  label?: string;
  onDone?: () => void;
}) {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      progress.value = 0;
      return;
    }
    if (reduceMotion) {
      progress.value = 1;
      const t = setTimeout(() => onDone?.(), 600);
      return () => clearTimeout(t);
    }
    progress.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    const t = setTimeout(() => onDone?.(), 1400);
    return () => clearTimeout(t);
  }, [onDone, progress, reduceMotion, visible]);

  const root = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.85, 1]) }],
  }));

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          ...absoluteFill,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 100,
        },
        root,
      ]}
    >
      <Animated.View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: "rgba(22,163,74,0.92)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#fff", fontSize: 36, fontWeight: "800" }}>✓</Text>
      </Animated.View>
      {label ? (
        <Text style={{ marginTop: 12, color: "#fff", fontWeight: "700", fontSize: 15 }}>
          {label}
        </Text>
      ) : null}
      {!reduceMotion
        ? [0, 1, 2, 3, 4, 5].map((i) => (
            <ConfettiDot key={i} index={i} progress={progress} />
          ))
        : null}
    </Animated.View>
  );
}

function ConfettiDot({
  index,
  progress,
}: {
  index: number;
  progress: SharedValue<number>;
}) {
  const angle = (index / 6) * Math.PI * 2;
  const style = useAnimatedStyle(() => {
    const d = interpolate(progress.value, [0, 1], [0, 56]);
    return {
      position: "absolute" as const,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: COLORS[index % COLORS.length],
      opacity: interpolate(progress.value, [0, 0.2, 1], [0, 1, 0]),
      transform: [
        { translateX: Math.cos(angle) * d },
        { translateY: Math.sin(angle) * d },
      ],
    };
  });
  return <Animated.View style={style} />;
}

const COLORS = ["#22c55e", "#3b82f6", "#f59e0b", "#ec4899", "#a855f7", "#14b8a6"];
const absoluteFill = {
  position: "absolute" as const,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
};
