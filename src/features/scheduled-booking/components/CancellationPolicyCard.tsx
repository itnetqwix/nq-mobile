import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useStaticStyles } from "../../../theme";

const POLICY_KEYS = ["beforeConfirm", "expertDeclines", "afterConfirm"] as const;

/** What happens if plans change — shown where the decision is made (final review), not mid-flow. */
export function CancellationPolicyCard() {
  const { t } = useAppTranslation();
  const styles = useStyles();
  return (
    <View testID="schedule-cancellation-policy" style={styles.card}>
      <Text style={styles.title}>{t("scheduledBooking.policy.title")}</Text>
      {POLICY_KEYS.map((k) => (
        <View key={k} style={styles.row}>
          <Text style={styles.bullet}>•</Text>
          <Text style={styles.text}>{t(`scheduledBooking.policy.${k}`)}</Text>
        </View>
      ))}
    </View>
  );
}

function useStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      card: {
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        gap: space.xs,
      },
      title: { ...typography.label, color: palette.text },
      row: { flexDirection: "row", gap: space.xs },
      bullet: { ...typography.bodySm, color: palette.textMuted },
      text: { ...typography.bodySm, color: palette.textMuted, flex: 1 },
    })
  );
}
