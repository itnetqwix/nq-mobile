import { Image } from "expo-image";
import React, { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { AmbientGlow } from "./AmbientGlow";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { brandImages } from "../../constants/images";
import { typography } from "../../theme";
import {
  SPLASH_ACCENT,
  SPLASH_BG_LIGHT,
  SPLASH_TEXT,
  SPLASH_TEXT_MUTED,
} from "./splashConstants";

const LOGO_W = 200;
const LOGO_H = 74;
const PROGRESS_W = 168;

type Props = {
  /** Overrides i18n `splash.preparing`. */
  message?: string;
  /**
   * When `false`, the logo is already settled (no entrance replay). Use this for
   * follow-on boot phases so the splash looks continuous instead of re-animating.
   */
  animateIn?: boolean;
};

/**
 * First-launch / cold-start splash — light brand canvas, logo settle-in,
 * and a single indeterminate progress track (no shimmer dots).
 */
export function BrandBootScreen({ message, animateIn = true }: Props) {
  const { t  } = useAppTranslation();
  const reduceMotion = useReduceMotion();
  const statusText = message ?? t("splash.preparing", { defaultValue: "Getting things ready" });
  const tagline = t("splash.tagline", {
    defaultValue: "Quick Sessions over the 'Net",
  });
  const words = useMemo(() => String(tagline).split(" "), [tagline]);
  const animated = animateIn && !reduceMotion;

  const enter = useSharedValue(animated ? 0 : 1);
  const halo = useSharedValue(0);
  const track = useSharedValue(0);

  useEffect(() => {
    if (animated) {
      // Logo settles with a small spring overshoot; the rest of the stack fades up behind it.
      enter.value = withSpring(1, { damping: 13, stiffness: 120, mass: 0.9 });
    } else {
      enter.value = 1;
    }
    if (!reduceMotion) {
      halo.value = withDelay(
        350,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          false
        )
      );
      track.value = withDelay(
        180,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }),
            withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.cubic) })
          ),
          -1,
          false
        )
      );
    }
  }, [animated, reduceMotion, enter, halo, track]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: interpolate(enter.value, [0, 0.35, 1], [0, 1, 1], "clamp"),
    transform: [
      { scale: interpolate(enter.value, [0, 1], [0.78, 1]) },
      { translateY: interpolate(enter.value, [0, 1], [14, 0]) },
    ],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(halo.value, [0, 1], [0.35, 0.8]),
    transform: [{ scale: interpolate(halo.value, [0, 1], [0.92, 1.18]) }],
  }));

  const fillStyle = useAnimatedStyle(() => {
    const p = track.value;
    const width = interpolate(p, [0, 0.5, 1], [0.22, 0.78, 0.35]);
    const translate = interpolate(p, [0, 1], [-PROGRESS_W * 0.08, PROGRESS_W * 0.08]);
    return {
      width: PROGRESS_W * width,
      transform: [{ translateX: translate }],
    };
  });

  return (
    <View style={styles.root}>
      <AmbientGlow color={SPLASH_ACCENT} />
      <View style={styles.stack}>
        <View style={styles.logoWrap}>
          <Animated.View pointerEvents="none" style={[styles.halo, haloStyle]} />
          <Animated.View style={logoStyle}>
            <Image
              source={brandImages.netqwixWordmark}
              style={styles.logo}
              contentFit="contain"
              accessibilityLabel="NetQwix"
            />
          </Animated.View>
        </View>

        <View
          style={styles.taglineRow}
          accessibilityRole="text"
          accessibilityLabel={tagline}
        >
          {words.map((word, i) => (
            <TaglineWord key={`${word}-${i}`} word={word} index={i} animated={animated} />
          ))}
        </View>

        <Animated.View
          entering={animated ? FadeIn.delay(650).duration(400) : undefined}
          style={styles.progressTrack}
          accessibilityRole="progressbar"
        >
          <Animated.View style={[styles.progressFill, fillStyle]} />
        </Animated.View>

        <Animated.Text
          entering={animated ? FadeInDown.delay(750).duration(400) : undefined}
          style={styles.status}
        >
          {statusText}
        </Animated.Text>
      </View>
    </View>
  );
}

/** One tagline word: fades up a beat after the previous one. */
function TaglineWord({ word, index, animated }: { word: string; index: number; animated: boolean }) {
  return (
    <Animated.Text
      entering={animated ? FadeInDown.delay(420 + index * 90).duration(420).easing(Easing.out(Easing.cubic)) : undefined}
      style={styles.taglineWord}
    >
      {word}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SPLASH_BG_LIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  stack: {
    alignItems: "center",
    width: "100%",
    maxWidth: 320,
  },
  logo: {
    width: LOGO_W,
    height: LOGO_H,
  },
  logoWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: LOGO_W * 1.15,
    height: LOGO_W * 1.15,
    borderRadius: LOGO_W,
    backgroundColor: "rgba(25, 118, 210, 0.10)",
  },
  taglineRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: 18,
    paddingHorizontal: 4,
    columnGap: 5,
  },
  taglineWord: {
    ...typography.bodyMd,
    color: SPLASH_TEXT,
    letterSpacing: 0.15,
    fontWeight: "600",
  },
  progressTrack: {
    width: PROGRESS_W,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(25, 118, 210, 0.14)",
    marginTop: 28,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: SPLASH_ACCENT,
  },
  status: {
    ...typography.caption,
    color: SPLASH_TEXT_MUTED,
    marginTop: 12,
    fontWeight: "500",
    letterSpacing: 0.2,
  },
});
