import React from "react";
import { StyleSheet, Text, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import { ScreenContainer } from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { space, typography, useThemeColors } from "../../../theme";

type Props = {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  style?: ViewStyle;
};

export function AuthScreenLayout({ title, subtitle, children, footer, style }: Props) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const styles = StyleSheet.create({
    brand: { alignItems: "center", width: "100%" },
    title: { ...typography.titleLg, color: c.textHeading, marginTop: space.sm, textAlign: "center" },
    subtitle: {
      ...typography.bodyMd,
      color: c.textMuted,
      marginTop: space.xxs,
      marginBottom: space.sm,
      textAlign: "center",
      lineHeight: 20,
    },
    card: {
      backgroundColor: c.surfaceElevated,
      borderRadius: 24,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      padding: space.md,
      shadowColor: c.brandNavy,
      shadowOpacity: 0.07,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 3,
    },
    footer: { marginTop: space.sm },
    scrollContent: { flexGrow: 1 },
  });

  return (
    <ScreenContainer
      scroll
      dismissKeyboardOnTap
      applyTopInset={false}
      applyBottomInset={false}
      clearFloatingTabBar={false}
      padding="lg"
      background={c.background}
      style={style}
      contentStyle={styles.scrollContent}
    >
      <Animated.View
        entering={reduceMotion ? undefined : FadeInDown.springify().damping(14).stiffness(110).duration(650)}
        style={styles.brand}
      >
        <NetqwixLogo variant="wordmark" fullWidth maxWidth={300} height={76} />
      </Animated.View>
      <FadeInView index={1}>
        <Text style={styles.title}>{title}</Text>
        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </FadeInView>
      <FadeInView index={2} style={styles.card}>
        {children}
      </FadeInView>
      {footer ? (
        <FadeInView index={3} style={styles.footer}>
          {footer}
        </FadeInView>
      ) : null}
    </ScreenContainer>
  );
}
