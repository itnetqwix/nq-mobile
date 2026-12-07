import React, { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn } from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { subscribeResult, type ResultPopup } from "../../lib/ui/resultPopup";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "./Icon";

const VISIBLE_MS = 1400;

/** Renders `showResult()`. Mount once near the app root. Never blocks touches. */
export function ResultPopupHost() {
  const [popup, setPopup] = useState<ResultPopup | null>(null);
  const reduceMotion = useReduceMotion();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      host: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", zIndex: 60 },
      card: {
        alignItems: "center",
        gap: space.sm,
        minWidth: 180,
        maxWidth: 280,
        paddingVertical: space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radii.xl,
        backgroundColor: palette.surfaceElevated,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        shadowColor: palette.overlayVideo,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.18,
        shadowRadius: 20,
        elevation: 10,
      },
      badge: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
      title: { ...typography.subtitle, color: palette.textHeading, textAlign: "center" },
    })
  );

  useEffect(
    () =>
      subscribeResult((next) => {
        setPopup(next);
        AccessibilityInfo.announceForAccessibility(next.title);
      }),
    []
  );

  useEffect(() => {
    if (!popup) return;
    const id = setTimeout(() => setPopup(null), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [popup]);

  if (!popup) return null;

  const badge = {
    success: { color: c.success, icon: "checkmark" as const },
    declined: { color: c.danger, icon: "close" as const },
    offline: { color: c.iconMuted, icon: "moon" as const },
  }[popup.tone];

  return (
    <View pointerEvents="none" style={styles.host}>
      <Animated.View
        key={popup.id}
        entering={reduceMotion ? FadeIn.duration(120) : ZoomIn.springify().damping(16).stiffness(220)}
        exiting={FadeOut.duration(180)}
        style={styles.card}
      >
        <Animated.View
          entering={reduceMotion ? undefined : ZoomIn.delay(110).springify().damping(11).stiffness(240)}
          style={[styles.badge, { backgroundColor: badge.color }]}
        >
          <Icon name={badge.icon} size={34} color={c.brandTextOn} />
        </Animated.View>
        <Text style={styles.title}>{popup.title}</Text>
      </Animated.View>
    </View>
  );
}
