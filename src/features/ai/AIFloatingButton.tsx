import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y";
import { durations, easings, layout, typography, useThemeColors, useThemedStyles } from "../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ZizzyMark } from "../../components/brand/ZizzyMark";
import { TAB_BAR_HIDE_OFFSET, tabBarTranslateY } from "../../navigation/TabBarScrollContext";
import { floatingTabBarBottomInset } from "../../navigation/tabBarInsets";
import type { ZizzySlot } from "./zizzyScreens";

type Props = {
  onPress: () => void;
  label?: string;
  bottom: number;
  slot?: ZizzySlot;
  compact?: boolean;
  /** Drop down with the tab bar when it hides on scroll. */
  followTabBar?: boolean;
};

/** Ends just above the home indicator once the bar is gone. */
const TAB_BAR_DROP = floatingTabBarBottomInset(0);

export default function AIFloatingButton({
  onPress,
  label,
  bottom,
  slot = "tab-right",
  compact,
  followTabBar,
}: Props) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useFabStyles();
  const reduceMotion = useReduceMotion();
  const size = compact ? 40 : 48;
  const bottomSv = useSharedValue(bottom);
  const scaleSv = useSharedValue(1);

  useEffect(() => {
    bottomSv.value = reduceMotion
      ? bottom
      : withTiming(bottom, { duration: durations.base, easing: easings.standard });
  }, [bottom, bottomSv, reduceMotion]);

  const wrapStyle = useAnimatedStyle(() => ({
    bottom: bottomSv.value,
    transform: [
      {
        translateY: followTabBar
          ? TAB_BAR_DROP * Math.min(tabBarTranslateY.value / TAB_BAR_HIDE_OFFSET, 1)
          : 0,
      },
      { scale: scaleSv.value },
    ],
  }), [followTabBar]);

  const a11yLabel = label
    ? t("ai.fabA11yWithLabel", { label })
    : t("ai.fabA11y");

  const sideStyle =
    slot === "call-left" || slot === "tab-left" ? { left: 12, right: undefined } : { right: 16, left: undefined };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrapper, sideStyle, wrapStyle, { width: size, height: size }]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          scaleSv.value = reduceMotion ? 0.96 : withTiming(0.92, { duration: durations.fast });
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
        <ZizzyMark size={compact ? 30 : 36} />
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
      button: {
        alignItems: "center",
        justifyContent: "center",
        shadowColor: c.overlayVideo,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.18,
        shadowRadius: 4,
        elevation: 4,
        flexDirection: "row",
      },
      label: {
        color: c.brandTextOn,
        marginLeft: 6,
      },
    })
  );
}
