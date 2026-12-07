import React from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import { ScreenContainer } from "../../../components/ui";
import { CloseButton } from "../../../components/ui/CloseButton";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { space, typography, useThemeColors } from "../../../theme";

type Props = {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Pinned to the bottom of the screen; scrolls with the form on short screens. */
  footer?: React.ReactNode;
  /** Shows a close button above the logo (auth opened on top of guest browsing). */
  onClose?: () => void;
  style?: ViewStyle;
};

/** Widest the form gets on tablets and landscape. */
const FORM_MAX_WIDTH = 440;

export function AuthScreenLayout({ title, subtitle, children, footer, onClose, style }: Props) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();

  return (
    <ScreenContainer
      scroll
      dismissKeyboardOnTap
      applyTopInset={false}
      applyBottomInset={false}
      clearFloatingTabBar={false}
      padding="lg"
      // Transparent so the glow behind runs unbroken into the status bar and home indicator areas.
      background="transparent"
      style={style}
      contentStyle={styles.scrollContent}
    >
      <View style={styles.column}>
        {onClose ? <CloseButton onPress={onClose} style={styles.close} /> : <View style={styles.topSpace} />}
        <Animated.View
          entering={reduceMotion ? undefined : FadeInDown.duration(420)}
          style={styles.header}
        >
          <NetqwixLogo variant="wordmark" maxWidth={188} height={52} compact />
          <Text style={[styles.title, { color: c.textHeading }]} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: c.textMuted }]}>{subtitle}</Text>
          ) : null}
        </Animated.View>
        <FadeInView index={1}>{children}</FadeInView>
        {footer ? (
          <FadeInView index={2} style={styles.footer}>
            {footer}
          </FadeInView>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingTop: 0 },
  column: { flexGrow: 1, width: "100%", maxWidth: FORM_MAX_WIDTH, alignSelf: "center" },
  topSpace: { height: space.md },
  close: { alignSelf: "flex-start", marginLeft: -space.xs },
  header: { alignItems: "center", marginBottom: space.lg },
  title: { ...typography.titleLg, marginTop: space.lg, textAlign: "center" },
  subtitle: { ...typography.bodyMd, marginTop: space.xs, textAlign: "center" },
  // The negative margin trims the container's bottom padding without losing its keyboard inset.
  footer: { marginTop: "auto", paddingTop: space.md, marginBottom: -space.smd },
});
