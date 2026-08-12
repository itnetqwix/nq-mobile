import { Image } from "expo-image";
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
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
  const statusText = message ?? t("splash.preparing", { defaultValue: "Getting things ready" });
  const tagline = t("splash.tagline", {
    defaultValue: "Quick Sessions over the 'Net",
  });

  const enter = useSharedValue(animateIn ? 0 : 1);
  const track = useSharedValue(0);

  useEffect(() => {
    if (animateIn) {
      enter.value = withTiming(1, {
        duration: 520,
        easing: Easing.out(Easing.cubic),
      });
    }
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
  }, [animateIn, enter, track]);

  const stackStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: interpolate(enter.value, [0, 1], [10, 0]) }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: interpolate(enter.value, [0, 0.4, 1], [0, 0.85, 1]),
    transform: [{ scale: interpolate(enter.value, [0, 1], [0.96, 1]) }],
  }));

  const fillStyle = useAnimatedStyle(() => {
    const t = track.value;
    const width = interpolate(t, [0, 0.5, 1], [0.22, 0.78, 0.35]);
    const translate = interpolate(t, [0, 1], [-PROGRESS_W * 0.08, PROGRESS_W * 0.08]);
    return {
      width: PROGRESS_W * width,
      transform: [{ translateX: translate }],
    };
  });

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.stack, stackStyle]}>
        <Animated.View style={logoStyle}>
          <Image
            source={brandImages.netqwixWordmark}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="NetQwix"
          />
        </Animated.View>

        <Text
          style={styles.tagline}
          accessibilityRole="text"
          accessibilityLabel={tagline}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {tagline}
        </Text>

        <View style={styles.progressTrack} accessibilityRole="progressbar">
          <Animated.View style={[styles.progressFill, fillStyle]} />
        </View>

        <Text style={styles.status}>{statusText}</Text>
      </Animated.View>
    </View>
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
  tagline: {
    // ponytail: bodyMd + wrap/shrink so "Quick Sessions over the 'Net" fits narrow phones
    ...typography.bodyMd,
    color: SPLASH_TEXT,
    marginTop: 16,
    paddingHorizontal: 4,
    width: "100%",
    textAlign: "center",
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
