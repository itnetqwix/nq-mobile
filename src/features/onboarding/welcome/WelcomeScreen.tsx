/**
 * Full-screen first-run welcome, shown once to a new account before the tour.
 * A plain absolute view (not a Modal) so system alerts after signup stay on top.
 */

import React, { useEffect } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Icon, type IconName } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { haptics } from "../../../lib/haptics";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { useZizzyStore } from "../../ai/zizzyStore";
import { useAuth } from "../../auth/context/AuthContext";
import { useTour } from "../tour/TourContext";
import { WELCOME_CONTENT } from "./welcomeContent";

export function WelcomeScreen() {
  const { welcome, startFromWelcome, skipFromWelcome } = useTour();
  const { user } = useAuth();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();

  // The floating assistant would sit on top of the start button.
  useEffect(() => {
    if (!welcome) return;
    useZizzyStore.getState().setCovered("welcome", true);
    return () => useZizzyStore.getState().setCovered("welcome", false);
  }, [welcome]);

  useEffect(() => {
    if (!welcome) return;
    haptics.success();
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, [welcome]);

  if (!welcome) return null;

  const { role, rows, timeline } = WELCOME_CONTENT[welcome];
  const firstName = String(user?.fullname ?? user?.fullName ?? "").trim().split(/\s+/)[0] ?? "";
  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.duration(380).delay(120 + i * 90));
  const base = `onboarding.welcome.${welcome}`;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.surface }]} accessibilityViewIsModal>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="welcome-bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.brand} stopOpacity={0.2} />
            <Stop offset="0.55" stopColor={c.brand} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#welcome-bg)" />
      </Svg>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={enter(0)} style={styles.header}>
          <NetqwixLogo variant="wordmark" maxWidth={168} height={44} compact align="start" />
          <View style={[styles.badge, { backgroundColor: c.brandSubtle }]}>
            <Text style={[styles.badgeText, { color: c.brand }]}>{t(`onboarding.welcome.role.${role}`)}</Text>
          </View>
          <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
            {firstName
              ? t(`${base}.titleNamed`, { name: firstName })
              : t(`${base}.title`)}
          </Text>
          <Text style={[styles.sub, { color: c.textSecondary }]}>{t(`${base}.subtitle`)}</Text>
        </Animated.View>

        <View style={styles.rows}>
          {rows.map((row: { id: string; icon: IconName }, i: number) => (
            <Animated.View
              key={row.id}
              entering={enter(i + 1)}
              style={[styles.row, { backgroundColor: c.surfaceElevated, borderColor: c.borderSubtle }]}
            >
              <View style={[styles.rowIcon, { backgroundColor: c.brandSubtle }]}>
                <Icon name={row.icon} size={20} color={c.brand} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: c.text }]}>{t(`${base}.${row.id}.title`)}</Text>
                <Text style={[styles.rowBody, { color: c.textSecondary }]}>{t(`${base}.${row.id}.body`)}</Text>
              </View>
              {timeline ? (
                <Icon
                  name={i === 0 ? "checkmark-circle" : "time-outline"}
                  size={18}
                  color={i === 0 ? c.brand : c.textMuted}
                />
              ) : null}
            </Animated.View>
          ))}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <Button label={t("onboarding.welcome.start")} size="lg" onPress={startFromWelcome} testID="welcome-start" />
        <Button label={t("onboarding.welcome.later")} variant="ghost" onPress={skipFromWelcome} testID="welcome-skip" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.lg },
  header: { gap: space.sm, alignItems: "flex-start" },
  badge: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radii.pill, marginTop: space.md },
  badgeText: { ...typography.captionStrong, letterSpacing: 0.4 },
  title: { ...typography.titleLg, letterSpacing: -0.4 },
  sub: { ...typography.body, lineHeight: 23 },
  rows: { gap: space.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...typography.labelStrong },
  rowBody: { fontSize: 13, lineHeight: 18 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xs },
});
