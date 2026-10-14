import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { haptics } from "../../lib/haptics";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { typography } from "../../theme";
import { AnimatedLogo } from "./AnimatedLogo";
import { LOGO_SOURCE } from "./logoPieces";
import { SplashAmbience } from "./SplashAmbience";
import { SplashBackdrop } from "./SplashBackdrop";
import { SPLASH_ACCENT, SPLASH_TEXT, SPLASH_TEXT_MUTED } from "./splashConstants";
import {
  PROGRESS_FADE_MS,
  STATUS_FADE_DURATION_MS,
  STATUS_FADE_MS,
  TAGLINE_START_MS,
  TAGLINE_WORD_MS,
  TAGLINE_WORD_STEP_MS,
  T_SNAP,
} from "./splashMotion";

/** Stable JS-side function for `runOnJS` (the UI-thread timeline can't call object methods directly). */
function fireSnapHaptic() {
  haptics.press();
}

/** Matches the native launch screen's logo width, so the JS splash picks up from identical pixels. */
export const SPLASH_LOGO_W = 220;
export const SPLASH_LOGO_H = (SPLASH_LOGO_W * LOGO_SOURCE.h) / LOGO_SOURCE.w;
const PROGRESS_W = 168;
const PROGRESS_PILL_W = PROGRESS_W * 0.42;

type Props = {
  /** Overrides i18n `splash.preparing`. */
  message?: string;
  /**
   * When `false`, the logo is already settled (no entrance replay). Use this for
   * follow-on boot phases so the splash looks continuous instead of re-animating.
   */
  animateIn?: boolean;
  /** Freeze looping motion (twinkle, progress, stardust) while the app mounts underneath. */
  calm?: boolean;
  /** Fired once the logo layers have painted — the moment the native launch screen can be dropped. */
  onReady?: () => void;
  /** 0 → 1 while the content lifts away during the reveal. */
  contentExit?: SharedValue<number>;
  /** > 0 once the iris has taken over drawing the backdrop; the static backdrop then hides. */
  iris?: SharedValue<number>;
  /** Rendered between the backdrop and the content (the iris overlay). */
  overlay?: React.ReactNode;
};

/**
 * First-launch / cold-start splash — light brand gradient with a soft spotlight and drifting stardust.
 * The logo starts exactly as the native launch screen shows it; then its own hand snaps, the red / blue /
 * green stars burst out of the fingertips into place and the tagline and a single indeterminate progress
 * track settle in. The logo animation lives in `AnimatedLogo`; the timeline in `splashMotion.ts`.
 *
 * Layers (bottom → top): static backdrop · iris overlay (reveal only) · content.
 */
export function BrandBootScreen({
  message,
  animateIn = true,
  calm = false,
  onReady,
  contentExit,
  iris,
  overlay,
}: Props) {
  const { t } = useAppTranslation();
  const reduceMotion = useReduceMotion();
  const statusText = message ?? t("splash.preparing", { defaultValue: "Getting things ready" });
  const tagline = t("splash.tagline", {
    defaultValue: "Quick Sessions over the 'Net",
  });
  const words = useMemo(() => String(tagline).split(" "), [tagline]);
  const animated = animateIn && !reduceMotion;

  // The timeline clock only starts once the logo layers have painted, so the snap, haptic and text all
  // stay in sync even if an image decode is a beat late.
  const [started, setStarted] = useState(!animated);
  const handleReady = useCallback(() => {
    setStarted(true);
    onReady?.();
  }, [onReady]);

  const track = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || calm || !started) {
      cancelAnimation(track);
      return;
    }
    // A short pill sweeps the track and rests briefly — transform only, no layout work per frame.
    track.value = withDelay(
      animated ? PROGRESS_FADE_MS : 180,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.cubic) }),
          withDelay(120, withTiming(0, { duration: 0 }))
        ),
        -1,
        false
      )
    );
  }, [animated, reduceMotion, calm, started, track]);

  // One haptic tick on the snap itself — only on the animated cold-start path (never reduce-motion / follow-on phases).
  // Scheduled from the UI-thread timeline (not a JS timer) so it lands with the flick even if JS is busy.
  const snapClock = useSharedValue(0);
  useEffect(() => {
    if (!animated || !started) return;
    snapClock.value = withDelay(T_SNAP, withTiming(1, { duration: 1 }, (finished) => {
      if (finished) runOnJS(fireSnapHaptic)();
    }));
  }, [animated, started, snapClock]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(track.value, [0, 1], [-PROGRESS_PILL_W, PROGRESS_W]) }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: iris && iris.value > 0.002 ? 0 : 1,
  }));

  const contentStyle = useAnimatedStyle(() => {
    const e = contentExit ? contentExit.value : 0;
    return {
      opacity: 1 - e,
      transform: [{ scale: 1 - 0.07 * e }, { translateY: -8 * e }],
    };
  });

  return (
    <View style={styles.root}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
        <SplashBackdrop />
      </Animated.View>

      {overlay}

      <Animated.View style={[StyleSheet.absoluteFill, contentStyle]}>
        <SplashAmbience animated={animated && started} calm={calm || reduceMotion} />

        {/* Dead centre of the screen — exactly where the native launch screen draws the logo. */}
        <View pointerEvents="none" style={styles.logoSlot}>
          <AnimatedLogo
            width={SPLASH_LOGO_W}
            animated={animated}
            started={started}
            calm={calm || reduceMotion}
            onReady={handleReady}
          />
        </View>

        {/* Text sits below the logo without pushing it: it is positioned from the centre, not stacked with it. */}
        {started ? (
          <View style={styles.below}>
            <View style={styles.taglineRow} accessibilityRole="text" accessibilityLabel={tagline}>
              {words.map((word, i) => (
                <TaglineWord key={`${word}-${i}`} word={word} index={i} animated={animated} />
              ))}
            </View>

            <Animated.View
              entering={animated ? FadeIn.delay(PROGRESS_FADE_MS).duration(360) : undefined}
              style={styles.progressTrack}
              accessibilityRole="progressbar"
            >
              <Animated.View style={[styles.progressFill, fillStyle]} />
            </Animated.View>

            <Animated.Text
              entering={animated ? FadeInDown.delay(STATUS_FADE_MS).duration(STATUS_FADE_DURATION_MS) : undefined}
              style={styles.status}
            >
              {statusText}
            </Animated.Text>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** One tagline word: fades up a beat after the previous one. */
function TaglineWord({ word, index, animated }: { word: string; index: number; animated: boolean }) {
  return (
    <Animated.Text
      entering={
        animated
          ? FadeInDown.delay(TAGLINE_START_MS + index * TAGLINE_WORD_STEP_MS)
              .duration(TAGLINE_WORD_MS)
              .easing(Easing.out(Easing.cubic))
          : undefined
      }
      style={styles.taglineWord}
    >
      {word}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  logoSlot: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "50%",
    height: SPLASH_LOGO_H,
    marginTop: -SPLASH_LOGO_H / 2,
    alignItems: "center",
  },
  below: {
    position: "absolute",
    left: 32,
    right: 32,
    top: "50%",
    marginTop: SPLASH_LOGO_H / 2 + 26,
    alignItems: "center",
  },
  taglineRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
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
    marginTop: 24,
    overflow: "hidden",
  },
  progressFill: {
    width: PROGRESS_PILL_W,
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
