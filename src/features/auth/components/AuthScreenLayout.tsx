import React from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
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
  const styles = StyleSheet.create({
    brand: { alignItems: "center", width: "100%" },
    title: { ...typography.titleLg, color: c.text, marginTop: space.sm, textAlign: "center" },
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
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      padding: space.md,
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
      <FadeInView index={0} style={styles.brand}>
        <NetqwixLogo variant="wordmark" fullWidth maxWidth={340} height={88} />
      </FadeInView>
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
