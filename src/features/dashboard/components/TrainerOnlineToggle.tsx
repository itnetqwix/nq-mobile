import React, { useCallback, useEffect, useRef } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useScaledTypography, useThemeColors, useThemedStyles } from "../../../theme";
import { haptics } from "../../../lib/haptics";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { PressableScale } from "../../../components/ui/PressableScale";
import { useNetworkOnline } from "../../../lib/networkStatusStore";

type Props = {
  value: boolean;
  /** Return `false` when the change was refused, so nothing is announced. */
  onToggle: (next: boolean) => Promise<boolean | void>;
  /** Flush inside a parent card (no outer margin / radius). */
  embedded?: boolean;
  /** Small header row: dot + label + switch (~40px). */
  compact?: boolean;
  /** Blocks turning online (going offline stays allowed). */
  disabled?: boolean;
};

/** One calm motion drives knob, colours and text together. */
const PRESENCE_MOTION = { duration: 320, easing: Easing.bezier(0.4, 0, 0.2, 1) };

const SIZES = {
  large: { width: 54, height: 32, knob: 26, stretch: 7 },
  small: { width: 34, height: 20, knob: 16, stretch: 4 },
} as const;

/** Plain switch; the knob stretches a little while it travels. `progress` runs 0 → 1. */
function PresenceSwitch({ progress, small }: { progress: SharedValue<number>; small?: boolean }) {
  const c = useThemeColors();
  const styles = useStyles();
  const size = small ? SIZES.small : SIZES.large;
  const inset = (size.height - size.knob) / 2;
  const travel = size.width - size.knob - inset * 2;

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.iconMuted, c.success]),
  }));
  const knobStyle = useAnimatedStyle(() => {
    const extra = size.stretch * Math.sin(Math.PI * progress.value);
    return {
      width: size.knob + extra,
      transform: [{ translateX: (travel - extra) * progress.value }],
    };
  });

  return (
    <Animated.View
      style={[{ width: size.width, height: size.height, borderRadius: size.height / 2, padding: inset }, trackStyle]}
    >
      <Animated.View style={[styles.knob, { height: size.knob, borderRadius: size.knob / 2 }, knobStyle]} />
    </Animated.View>
  );
}

export function TrainerOnlineToggle({
  value,
  onToggle,
  embedded,
  compact,
  disabled = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const text = useScaledTypography();
  const deviceOnline = useNetworkOnline();
  const reduceMotion = useReduceMotion();
  const savingRef = useRef(false);
  const progress = useSharedValue(value ? 1 : 0);

  // `value` is the only truth: the parent flips it at once and flips it back on failure.
  useEffect(() => {
    progress.value = reduceMotion ? (value ? 1 : 0) : withTiming(value ? 1 : 0, PRESENCE_MOTION);
  }, [value, reduceMotion, progress]);

  const handlePress = useCallback(async () => {
    if (savingRef.current) return;
    const next = !value;
    if (next && disabled) {
      Alert.alert(
        t("trainerOnline.alertTitle"),
        t("trainerOnline.setupRequired", {
          defaultValue: "Finish setup (including wallet PIN) before going online.",
        })
      );
      return;
    }
    savingRef.current = true;
    try {
      await onToggle(next);
    } catch (e: unknown) {
      haptics.error();
      Alert.alert(
        t("trainerOnline.alertTitle"),
        e instanceof Error ? e.message : t("trainerOnline.updateFailed")
      );
    } finally {
      savingRef.current = false;
    }
  }, [value, disabled, onToggle, t]);

  const blockOnline = disabled && !value;

  const surfaceStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.surfaceMuted, c.successSubtle]),
    borderColor: interpolateColor(progress.value, [0, 1], [c.borderSubtle, c.success]),
  }));

  const offStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const onStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const a11y = {
    accessibilityRole: "switch" as const,
    accessibilityState: { checked: value, disabled: blockOnline },
    accessibilityLabel: value ? t("trainerOnline.onlineA11y") : t("trainerOnline.offlineA11y"),
  };

  if (compact) {
    return (
      <PressableScale onPress={() => void handlePress()} hitSlop={10} disabled={blockOnline} {...a11y}>
        <Animated.View style={[styles.compactPill, surfaceStyle, blockOnline && styles.blocked]}>
          <Text
            style={[text.caption, styles.compactLabel, { color: value ? c.successText : c.textSecondary }]}
            numberOfLines={1}
          >
            {value ? t("trainerOnline.online") : t("trainerOnline.offline")}
            {!deviceOnline
              ? ` · ${t("trainerOnline.deviceOfflineShort", { defaultValue: "No network" })}`
              : ""}
          </Text>
          <PresenceSwitch progress={progress} small />
        </Animated.View>
      </PressableScale>
    );
  }

  return (
    <PressableScale onPress={() => void handlePress()} disabled={blockOnline} {...a11y}>
      <Animated.View style={[styles.card, surfaceStyle, embedded && styles.cardEmbedded]}>
        <View style={styles.copy}>
          {/* Both states are stacked and cross-faded, so nothing jumps or reflows. */}
          <View>
            <Animated.View style={onStyle}>
              <Text style={[styles.title, { color: c.successText }]}>{t("trainerOnline.onlineTitle")}</Text>
              <Text style={[styles.subtitle, { color: c.successText }]} numberOfLines={2}>
                {t("trainerOnline.onlineSubtitle")}
              </Text>
            </Animated.View>
            <Animated.View style={[styles.offLayer, offStyle]}>
              <Text style={[styles.title, { color: c.textHeading }]}>{t("trainerOnline.offlineTitle")}</Text>
              <Text style={[styles.subtitle, { color: c.textMuted }]} numberOfLines={2}>
                {t("trainerOnline.offlineSubtitle", { defaultValue: "Hidden from Instant Lesson" })}
              </Text>
            </Animated.View>
          </View>
          {!deviceOnline ? (
            <Text style={[styles.deviceHint, { color: c.textMuted }]} numberOfLines={2}>
              {t("trainerOnline.deviceOfflineHint", {
                defaultValue: "You're offline: status won't sync until you're back",
              })}
            </Text>
          ) : null}
        </View>
        <View style={blockOnline && styles.blocked}>
          <PresenceSwitch progress={progress} />
        </View>
      </Animated.View>
    </PressableScale>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      card: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        marginTop: space.md,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
        minHeight: 64,
        borderRadius: radii.lg,
        borderWidth: 1.5,
      },
      cardEmbedded: { marginTop: 0, borderRadius: 0, borderWidth: 0 },
      copy: { flex: 1 },
      title: { ...typography.labelStrong },
      subtitle: { ...typography.captionStrong, marginTop: 2, lineHeight: 15 },
      deviceHint: { ...typography.captionStrong, marginTop: 4, lineHeight: 14 },
      blocked: { opacity: 0.55 },
      offLayer: { position: "absolute", top: 0, left: 0, right: 0 },
      knob: { backgroundColor: palette.brandTextOn },
      compactPill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingLeft: 10,
        paddingRight: 4,
        paddingVertical: 3,
        borderRadius: radii.pill,
        borderWidth: 1,
        maxWidth: "100%",
      },
      compactLabel: { fontWeight: "700", flexShrink: 1 },
    })
  );
}
