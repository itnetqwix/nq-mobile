import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { durations, easings } from "../../../theme/motion";
import { radii, space, typography, useThemedStyles } from "../../../theme";

type Props = {
  phase: number;
  phaseTotal: number;
  title: string;
  subtitle: string;
  steps: { key: string; label: string; done: boolean; active: boolean }[];
};

export function VerificationProgressHeader({
  phase,
  phaseTotal,
  title,
  subtitle,
  steps,
}: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const trackW = useSharedValue(0);
  const fillW = useSharedValue(0);
  const ratio = Math.min(1, Math.max(0, phase / Math.max(phaseTotal, 1)));

  useEffect(() => {
    fillW.value = withTiming(trackW.value * ratio, {
      duration: durations.slow,
      easing: easings.decelerate,
    });
  }, [fillW, ratio, trackW]);

  const fillStyle = useAnimatedStyle(() => ({ width: fillW.value }));

  return (
    <FadeInView key={`phase-${phase}`} style={styles.wrap}>
      <Text style={styles.phase}>
        {t("verification.stepOf", { phase, total: phaseTotal })}
      </Text>
      <View
        style={styles.phaseTrack}
        onLayout={(e) => {
          trackW.value = e.nativeEvent.layout.width;
          fillW.value = e.nativeEvent.layout.width * ratio;
        }}
      >
        <Animated.View style={[styles.phaseFill, fillStyle]} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <View style={styles.track}>
        {steps.map((s, i) => (
          <FadeInView key={s.key} index={i} style={styles.stepRow}>
            <View
              style={[
                styles.dot,
                s.done && styles.dotDone,
                s.active && !s.done && styles.dotActive,
              ]}
            />
            <Text
              style={[
                typography.label,
                styles.stepLabel,
                s.active ? styles.stepLabelActive : null,
                s.done ? styles.stepLabelDone : null,
              ]}
            >
              {s.label}
            </Text>
          </FadeInView>
        ))}
      </View>
    </FadeInView>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: { marginBottom: space.lg },
      phase: {
        ...typography.label,
        color: c.brand,
        textTransform: "uppercase",
        letterSpacing: 0.6,
        marginBottom: space.xs,
      },
      phaseTrack: {
        height: 4,
        borderRadius: radii.pill,
        backgroundColor: c.neutral200,
        overflow: "hidden",
        marginBottom: space.md,
      },
      phaseFill: {
        height: "100%",
        borderRadius: radii.pill,
        backgroundColor: c.brand,
      },
      title: { ...typography.titleLg, color: c.text, marginBottom: space.xs },
      subtitle: { ...typography.bodyMd, color: c.textMuted, marginBottom: space.md },
      track: {
        backgroundColor: c.surface,
        borderRadius: radii.lg,
        padding: space.md,
        borderWidth: 1,
        borderColor: c.border,
      },
      stepRow: { flexDirection: "row", alignItems: "center", marginBottom: space.sm },
      dot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: c.neutral300,
        marginRight: space.sm,
      },
      dotActive: { backgroundColor: c.brand },
      dotDone: { backgroundColor: c.success },
      stepLabel: { color: c.textMuted, flex: 1 },
      stepLabelActive: { color: c.text, fontWeight: "600" },
      stepLabelDone: { color: c.successText },
    })
  );
}
