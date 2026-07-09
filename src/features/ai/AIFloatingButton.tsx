import React, { useRef } from "react";
import { Animated, Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "../../lib/a11y";
import { floatingTabBarBottomInset } from "../../navigation/FloatingTabBar";
import { typography, useThemeColors, useThemedStyles } from "../../theme";
import { useAppTranslation } from "../../i18n/useAppTranslation";

/** Extra gap so the FAB clears the floating tab pill. */
const FAB_CLEARANCE_ABOVE_TAB = 12;

type Props = {
  onPress: () => void;
  label?: string;
};

export default function AIFloatingButton({ onPress, label }: Props) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useFabStyles();
  const insets = useSafeAreaInsets();
  const bottom = floatingTabBarBottomInset(insets.bottom) + FAB_CLEARANCE_ABOVE_TAB;

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(0.4)).current;
  const reduceMotion = useReduceMotion();

  React.useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(0.55);
      return;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.8, duration: 1500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.4, duration: 1500, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim, reduceMotion]);

  const handlePressIn = () => {
    if (reduceMotion) {
      scaleAnim.setValue(0.96);
      return;
    }
    Animated.spring(scaleAnim, { toValue: 0.9, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    if (reduceMotion) {
      scaleAnim.setValue(1);
      return;
    }
    Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }).start();
  };

  const a11yLabel = label
    ? t("ai.fabA11yWithLabel", { label })
    : t("ai.fabA11y");

  return (
    <Animated.View
      style={[styles.wrapper, { bottom, transform: [{ scale: scaleAnim }] }]}
    >
      <Animated.View
        style={[
          styles.pulseRing,
          {
            backgroundColor: colors.brandAccent,
            opacity: pulseAnim,
          },
        ]}
      />
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.button, { backgroundColor: colors.brand }]}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
      >
        <Ionicons name="sparkles" size={22} color={colors.brandTextOn} />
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
        right: 20,
        zIndex: 999,
      },
      pulseRing: {
        position: "absolute",
        width: 64,
        height: 64,
        borderRadius: 32,
        top: -4,
        left: -4,
      },
      button: {
        width: 56,
        height: 56,
        borderRadius: 28,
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
