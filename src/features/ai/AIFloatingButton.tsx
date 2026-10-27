import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y";
import { durations, easings, layout, typography, useThemeColors, useThemedStyles } from "../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ZizzyMark } from "../../components/brand/ZizzyMark";
import type { ZizzySlot } from "./zizzyScreens";

type Props = {
  onPress: () => void;
  label?: string;
  bottom: number;
  slot?: ZizzySlot;
  compact?: boolean;
};

export default function AIFloatingButton({
  onPress,
  label,
  bottom,
  slot = "tab-right",
  compact,
}: Props) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useFabStyles();
  const reduceMotion = useReduceMotion();
  const size = compact ? 44 : 56;
  const bottomSv = useSharedValue(bottom);
  const pulseSv = useSharedValue(reduceMotion ? 0.55 : 0.4);
  const scaleSv = useSharedValue(1);

  useEffect(() => {
    bottomSv.value = reduceMotion
      ? bottom
      : withTiming(bottom, { duration: durations.base, easing: easings.standard });
  }, [bottom, bottomSv, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      pulseSv.value = 0.55;
      return;
    }
    pulseSv.value = withRepeat(
      withTiming(0.8, { duration: 1500 }),
      -1,
      true
    );
    return () => cancelAnimation(pulseSv);
  }, [pulseSv, reduceMotion]);

  const wrapStyle = useAnimatedStyle(() => ({
    bottom: bottomSv.value,
    transform: [{ scale: scaleSv.value }],
  }));
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulseSv.value }));

  const a11yLabel = label
    ? t("ai.fabA11yWithLabel", { label })
    : t("ai.fabA11y");

  const sideStyle =
    slot === "call-left" ? { left: 12, right: undefined } : { right: 16, left: undefined };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrapper, sideStyle, wrapStyle, { width: size, height: size }]}
    >
      <Animated.View
        style={[
          styles.pulseRing,
          pulseStyle,
          {
            backgroundColor: colors.brandAccent,
            width: size + 8,
            height: size + 8,
            borderRadius: (size + 8) / 2,
            top: -4,
            left: -4,
          },
        ]}
      />
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          scaleSv.value = reduceMotion ? 0.96 : withTiming(0.9, { duration: durations.fast });
        }}
        onPressOut={() => {
          scaleSv.value = reduceMotion ? 1 : withTiming(1, { duration: durations.fast });
        }}
        style={[
          styles.button,
          {
            backgroundColor: colors.brand,
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
      >
        <ZizzyMark size={compact ? 36 : 44} />
        {label ? (
          <Text style={[typography.label, styles.label]}>{label}</Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

function useFabStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrapper: {
        position: "absolute",
        zIndex: 40,
        minWidth: layout.minTapTarget,
        minHeight: layout.minTapTarget,
      },
      pulseRing: {
        position: "absolute",
      },
      button: {
        alignItems: "center",
        justifyContent: "center",
        shadowColor: c.overlayVideo,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 8,
        flexDirection: "row",
      },
      label: {
        color: c.brandTextOn,
        marginLeft: 6,
      },
    })
  );
}
