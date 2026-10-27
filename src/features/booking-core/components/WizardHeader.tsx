import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { durations, easings } from "../../../theme/motion";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { WizardStep } from "../../instant-lesson/booking-wizard/types";
import { Icon } from "@/components/ui";

type Props = {
  step: WizardStep;
  stepNum: number;
  totalSteps: number;
  onGoBack: () => void;
};

export function WizardHeader({ step: _step, stepNum, totalSteps, onGoBack }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const trackW = useSharedValue(0);
  const fillW = useSharedValue(0);
  const ratio = Math.min(1, Math.max(0, stepNum / Math.max(totalSteps, 1)));
  const isFirstStep = stepNum <= 1;

  useEffect(() => {
    const next = trackW.value * ratio;
    fillW.value = reduceMotion
      ? next
      : withTiming(next, { duration: durations.slow, easing: easings.decelerate });
  }, [fillW, ratio, reduceMotion, trackW]);

  const fillStyle = useAnimatedStyle(() => ({ width: fillW.value }));

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={onGoBack}
          style={styles.headerBtn}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={isFirstStep ? t("instantLesson.wizardClose") : t("instantLesson.wizardBack")}
        >
          <Icon
            name={isFirstStep ? "close" : "chevron-back"}
            size={22}
            color={c.brandNavy}
          />
          <Text style={styles.headerBtnText}>
            {isFirstStep ? t("instantLesson.wizardClose") : t("instantLesson.wizardBack")}
          </Text>
        </Pressable>
        <Text style={styles.stepPill}>
          {t("instantLesson.wizardStep", { current: stepNum, total: totalSteps })}
        </Text>
        <View style={{ width: 72 }} />
      </View>
      <View
        style={styles.progressTrack}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("instantLesson.wizardStep", { current: stepNum, total: totalSteps })}
        accessibilityValue={{ min: 0, max: totalSteps, now: stepNum }}
        onLayout={(e) => {
          trackW.value = e.nativeEvent.layout.width;
          fillW.value = e.nativeEvent.layout.width * ratio;
        }}
      >
        <Animated.View style={[styles.progressFill, fillStyle]} />
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        paddingHorizontal: space.md,
        marginBottom: space.sm,
        gap: space.sm,
      },
      headerRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      },
      headerBtn: { flexDirection: "row", alignItems: "center", gap: space.xs, width: 88 },
      headerBtnText: { ...typography.bodyMdStrong, color: c.brandNavy },
      stepPill: {
        ...typography.captionStrong,
        color: c.textMuted,
        backgroundColor: c.surfaceMuted,
        paddingHorizontal: space.smd,
        paddingVertical: space.sm,
        borderRadius: radii.pill,
        overflow: "hidden",
      },
      progressTrack: {
        height: 4,
        borderRadius: 2,
        backgroundColor: c.surfaceMuted,
        overflow: "hidden",
      },
      progressFill: {
        height: "100%",
        borderRadius: 2,
        backgroundColor: c.brandNavy,
      },
    })
  );
}
