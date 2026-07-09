import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { WizardStep } from "./types";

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
  const isFirstStep = stepNum <= 1;
  const progress = Math.min(1, Math.max(0, stepNum / totalSteps));

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Pressable onPress={onGoBack} style={styles.headerBtn} hitSlop={12}>
          <Ionicons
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
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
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
      headerBtn: { flexDirection: "row", alignItems: "center", gap: 4, width: 88 },
      headerBtnText: { ...typography.bodyMd, fontWeight: "600", color: c.brandNavy },
      stepPill: {
        ...typography.caption,
        fontWeight: "700",
        color: c.textMuted,
        backgroundColor: c.surfaceMuted,
        paddingHorizontal: 12,
        paddingVertical: 6,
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
