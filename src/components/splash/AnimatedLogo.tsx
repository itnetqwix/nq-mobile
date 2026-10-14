import { Image } from "expo-image";
import React, { useCallback, useEffect, useRef } from "react";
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
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { logoPieceImages } from "../../constants/images";
import { LOGO_FINGERTIP, LOGO_PIECES, LOGO_SOURCE, pieceCenter, type LogoPieceName } from "./logoPieces";
import { SPLASH_ACCENT } from "./splashConstants";
import {
  buildSparkles,
  FLASH_MS,
  FLICK_MS,
  RIPPLE_COUNT,
  RIPPLE_MS,
  RIPPLE_STAGGER_MS,
  SPARKLE_MS,
  STAR_STAGGER_MS,
  T_SNAP,
  WINDUP_START_MS,
  type SparkleSpec,
} from "./splashMotion";

type StarName = "red" | "blue" | "green";
const STARS: StarName[] = ["red", "blue", "green"];
const PIECES: LogoPieceName[] = ["hand", "wordmark", "red", "blue", "green"];

/** Spin (degrees) each star unwinds from as it leaves the fingertips. */
const STAR_SPIN: Record<StarName, number> = { red: -160, blue: 140, green: -120 };
/** Which way each star's flight path bows (+1 / -1), so the three arcs fan out instead of overlapping. */
const STAR_BOW: Record<StarName, number> = { red: 1, blue: -1, green: 1 };
const STAR_TWINKLE_MS: Record<StarName, number> = { red: 1400, blue: 1750, green: 1550 };

const SPARKLE_TONES = ["#FFC94D", "#E8503A", "#3B9AD6", "#FFFFFF"] as const;
/** Four-point sparkle in a 24x24 box. */
const SPARKLE_PATH = "M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z";
const FLASH_YELLOW = "#FFD34D";

// Decode the layers into memory before the splash mounts so the first frame never waits on an image.
try {
  PIECES.forEach((name) => {
    void Image.loadAsync(logoPieceImages[name]).catch(() => {});
  });
} catch {
  /* test / unsupported platform */
}

type Props = {
  /** Rendered width in px; height follows the logo's aspect ratio. */
  width: number;
  /** Play the snap sequence. `false` renders the settled logo (stars home), identical to the artwork. */
  animated: boolean;
  /** Timeline clock: the sequence starts the moment this turns true (after the layers have painted). */
  started: boolean;
  /** Freeze looping motion (twinkle) — set while the app mounts underneath. */
  calm: boolean;
  /** Fired once when every layer has loaded (or after a short cap), so the caller can reveal the splash. */
  onReady?: () => void;
};

/**
 * The real NetQwix logo, animated as layers. At rest it is exactly `netqwix_logo-fulll.png`, minus the
 * stars — which is also what the native launch screen shows, so the hand-off is pixel-identical. Then the
 * hand tenses and snaps; a glow, shock ripples and sparkles pop at the fingertips; and the red / blue /
 * green stars fly out of the snap along arcs into their places, where they twinkle.
 * Transform / opacity only, all on the UI thread.
 */
export function AnimatedLogo({ width, animated, started, calm, onReady }: Props) {
  const scale = width / LOGO_SOURCE.w;
  const height = LOGO_SOURCE.h * scale;
  const loaded = useRef(0);
  const fired = useRef(false);

  const fire = useCallback(() => {
    if (fired.current) return;
    fired.current = true;
    onReady?.();
  }, [onReady]);

  const markLoaded = useCallback(() => {
    loaded.current += 1;
    if (loaded.current >= PIECES.length) fire();
  }, [fire]);

  useEffect(() => {
    // Never let a slow decode hold the splash hostage.
    const cap = setTimeout(fire, 450);
    return () => clearTimeout(cap);
  }, [fire]);

  const play = animated && started;
  const fingertip = { x: LOGO_FINGERTIP.x * scale, y: LOGO_FINGERTIP.y * scale };

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="NetQwix"
      importantForAccessibility="yes"
      style={{ width, height }}
    >
      <Layer name="wordmark" scale={scale} onLoad={markLoaded} />
      {animated ? <Ripples at={fingertip} play={play} /> : null}
      {animated ? <Glow at={fingertip} scale={scale} play={play} /> : null}
      <Hand scale={scale} animated={animated} play={play} onLoad={markLoaded} />
      {animated ? <Sparkles at={fingertip} play={play} /> : null}
      {STARS.map((name) => (
        <Star
          key={name}
          name={name}
          scale={scale}
          animated={animated}
          play={play}
          calm={calm}
          onLoad={markLoaded}
        />
      ))}
    </View>
  );
}

function box(name: LogoPieceName, scale: number) {
  const p = LOGO_PIECES[name];
  return { left: p.x * scale, top: p.y * scale, width: p.w * scale, height: p.h * scale };
}

function LayerImage({ name, onLoad }: { name: LogoPieceName; onLoad?: () => void }) {
  return (
    <Image
      source={logoPieceImages[name]}
      style={StyleSheet.absoluteFill}
      contentFit="fill"
      cachePolicy="memory"
      priority="high"
      transition={0}
      onLoad={onLoad}
    />
  );
}

function Layer({ name, scale, onLoad }: { name: LogoPieceName; scale: number; onLoad?: () => void }) {
  return (
    <View pointerEvents="none" style={[styles.piece, box(name, scale)]}>
      <LayerImage name={name} onLoad={onLoad} />
    </View>
  );
}

function Hand({
  scale,
  animated,
  play,
  onLoad,
}: {
  scale: number;
  animated: boolean;
  play: boolean;
  onLoad: () => void;
}) {
  const press = useSharedValue(0);
  const flick = useSharedValue(0);

  useEffect(() => {
    if (!play) return;
    // Anticipation: a slow squeeze and lean-back, released the instant the snap lands.
    press.value = withSequence(
      withDelay(
        WINDUP_START_MS,
        withTiming(1, { duration: T_SNAP - WINDUP_START_MS, easing: Easing.inOut(Easing.cubic) })
      ),
      withTiming(0, { duration: FLICK_MS, easing: Easing.out(Easing.quad) })
    );
    // The snap: a quick flick forward, then a small wobbly settle.
    flick.value = withDelay(
      T_SNAP,
      withSequence(
        withTiming(1, { duration: FLICK_MS, easing: Easing.out(Easing.quad) }),
        withSpring(0, { damping: 8, stiffness: 240, mass: 0.6 })
      )
    );
  }, [play, press, flick]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${-5 * press.value + 9 * flick.value}deg` },
      { scaleX: 1 - 0.05 * press.value + 0.05 * flick.value },
      { scaleY: 1 + 0.03 * press.value - 0.03 * flick.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.piece, box("hand", scale), animated ? styles.handOrigin : null, animated ? style : null]}
    >
      <LayerImage name="hand" onLoad={onLoad} />
    </Animated.View>
  );
}

function Star({
  name,
  scale,
  animated,
  play,
  calm,
  onLoad,
}: {
  name: StarName;
  scale: number;
  animated: boolean;
  play: boolean;
  calm: boolean;
  onLoad: () => void;
}) {
  const burst = useSharedValue(animated ? 0 : 1);
  const glint = useSharedValue(0);

  const home = pieceCenter(name);
  // Offset from where the star rests back to the fingertips it launches from.
  const fromX = (LOGO_FINGERTIP.x - home.x) * scale;
  const fromY = (LOGO_FINGERTIP.y - home.y) * scale;
  const dist = Math.hypot(fromX, fromY) || 1;
  // Unit vector perpendicular to the flight path, used to bow it into an arc.
  const perpX = (-fromY / dist) * STAR_BOW[name];
  const perpY = (fromX / dist) * STAR_BOW[name];
  const bulge = dist * 0.32;
  const spin = STAR_SPIN[name];
  const stagger = STAR_STAGGER_MS[name];

  useEffect(() => {
    if (!play) return;
    // Under-damped spring: the star overshoots its spot, pops slightly large, then settles.
    burst.value = withDelay(T_SNAP + stagger, withSpring(1, { damping: 10, stiffness: 120, mass: 0.8 }));
  }, [play, burst, stagger]);

  useEffect(() => {
    if (calm || (animated && !play)) {
      cancelAnimation(glint);
      return;
    }
    const period = STAR_TWINKLE_MS[name];
    // Twinkle only begins once the star has landed.
    glint.value = withDelay(
      animated ? T_SNAP + stagger + 900 : 200 + stagger * 4,
      withRepeat(
        withSequence(
          withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: period, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      )
    );
  }, [animated, play, calm, glint, name, stagger]);

  const style = useAnimatedStyle(() => {
    const b = burst.value;
    const arc = bulge * Math.sin(Math.PI * Math.min(1, Math.max(0, b)));
    return {
      opacity: interpolate(b, [0, 0.1], [0, 1], "clamp"),
      transform: [
        { translateX: fromX * (1 - b) + perpX * arc },
        { translateY: fromY * (1 - b) + perpY * arc },
        { rotate: `${spin * (1 - b) + glint.value * 4}deg` },
        { scale: Math.max(0, b) * (1 + 0.07 * glint.value) },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.piece, box(name, scale), style]}>
      <LayerImage name={name} onLoad={onLoad} />
    </Animated.View>
  );
}

/** Warm light that gathers at the fingertips during the wind-up, then pops on the snap. */
function Glow({ at, scale, play }: { at: { x: number; y: number }; scale: number; play: boolean }) {
  const p = useSharedValue(0);
  const size = 520 * scale;

  useEffect(() => {
    if (!play) return;
    p.value = withSequence(
      withDelay(
        WINDUP_START_MS,
        withTiming(1, { duration: T_SNAP - WINDUP_START_MS, easing: Easing.in(Easing.quad) })
      ),
      withTiming(2, { duration: FLASH_MS, easing: Easing.out(Easing.cubic) })
    );
  }, [play, p]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 1, 1.12, 2], [0, 0.5, 0.9, 0], "clamp"),
    transform: [{ scale: interpolate(p.value, [0, 1, 2], [0.2, 0.35, 1.5], "clamp") }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.piece, { left: at.x - size / 2, top: at.y - size / 2, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="snapGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={FLASH_YELLOW} stopOpacity={0.95} />
            <Stop offset="100%" stopColor={FLASH_YELLOW} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#snapGlow)" />
      </Svg>
    </Animated.View>
  );
}

const RING = 56;

/** Shock rings spreading out from the fingertips through the backdrop (scale + fade only). */
function Ripples({ at, play }: { at: { x: number; y: number }; play: boolean }) {
  return (
    <>
      {Array.from({ length: RIPPLE_COUNT }, (_, i) => (
        <Ripple key={i} at={at} play={play} delay={T_SNAP + i * RIPPLE_STAGGER_MS} />
      ))}
    </>
  );
}

function Ripple({ at, play, delay }: { at: { x: number; y: number }; play: boolean; delay: number }) {
  const p = useSharedValue(0);

  useEffect(() => {
    if (!play) return;
    p.value = withDelay(delay, withTiming(1, { duration: RIPPLE_MS, easing: Easing.out(Easing.cubic) }));
  }, [play, delay, p]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.06, 1], [0, 0.28, 0], "clamp"),
    transform: [{ scale: interpolate(p.value, [0, 1], [0.4, 9]) }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.piece, styles.ring, { left: at.x - RING / 2, top: at.y - RING / 2 }, style]}
    />
  );
}

function Sparkles({ at, play }: { at: { x: number; y: number }; play: boolean }) {
  const specs = useRef(buildSparkles()).current;
  return (
    <>
      {specs.map((spec, i) => (
        <Sparkle key={i} spec={spec} at={at} play={play} />
      ))}
    </>
  );
}

function Sparkle({ spec, at, play }: { spec: SparkleSpec; at: { x: number; y: number }; play: boolean }) {
  const p = useSharedValue(0);

  useEffect(() => {
    if (!play) return;
    p.value = withDelay(T_SNAP + spec.delay, withTiming(1, { duration: SPARKLE_MS, easing: Easing.out(Easing.cubic) }));
  }, [play, spec, p]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.1, 0.65, 1], [0, 1, 0.8, 0], "clamp"),
    transform: [
      { translateX: spec.dx * p.value },
      { translateY: spec.dy * p.value },
      { rotate: `${spec.spin * p.value}deg` },
      { scale: interpolate(p.value, [0, 0.2, 1], [0, 1.25, 0.4], "clamp") },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.piece,
        { left: at.x - spec.size / 2, top: at.y - spec.size / 2, width: spec.size, height: spec.size, opacity: 0 },
        style,
      ]}
    >
      <Svg width={spec.size} height={spec.size} viewBox="0 0 24 24">
        <Path d={SPARKLE_PATH} fill={SPARKLE_TONES[spec.tone % SPARKLE_TONES.length]} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  piece: { position: "absolute" },
  handOrigin: { transformOrigin: "50% 90%" },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 0.75,
    borderColor: SPLASH_ACCENT,
    opacity: 0,
  },
});
