import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useRoleLabels } from "../../../lib/intl/useRoleLabels";
import { Icon } from "@/components/ui";
import { useTrainerSoftGate } from "../softGate/TrainerSoftGateContext";
import { requestVerificationStart } from "../verificationStartEvents";

/**
 * Verification reminder for the expert Home. It sits in the page (it used to float over the
 * header of every screen, with no way to close it).
 */
export function GracePeriodBanner() {
  const c = useThemeColors();
  const styles = useStyles();
  const { t } = useAppTranslation();
  const { expert } = useRoleLabels();
  const { softGate, status } = useTrainerSoftGate();
  const days = status?.grace_days_remaining ?? 0;

  if (!status?.in_grace_period || days <= 0 || status.status === "rejected") return null;
  // Held back and already submitted: there is nothing left to do but wait.
  if (softGate && status.submitted_for_review_at) return null;

  const daysLabel = t("verification.days", { count: days });

  return (
    <Pressable style={styles.wrap} onPress={requestVerificationStart} accessibilityRole="button">
      <Icon name="time-outline" size={20} color={c.brand} style={styles.icon} />
      <View style={styles.body}>
        <Text style={styles.title}>
          {t("verification.gracePeriodTitle", {
            expert,
            defaultValue: `${expert} verification`,
          })}
        </Text>
        <Text style={styles.text}>
          {softGate
            ? t("verification.gracePeriodBlockedBody", { days: daysLabel })
            : t("verification.gracePeriodBody", { days: daysLabel })}
        </Text>
        <Text style={styles.link}>{t("verification.gracePeriodCta")}</Text>
      </View>
    </Pressable>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "flex-start",
        backgroundColor: palette.brandSubtle,
        borderRadius: radii.md,
        padding: space.md,
        marginTop: space.sm,
        marginBottom: space.sm,
        borderWidth: 1,
        borderColor: palette.border,
      },
      icon: { marginRight: space.sm, marginTop: 2 },
      body: { flex: 1 },
      title: { ...typography.subtitle, color: palette.brand, marginBottom: 4 },
      text: { ...typography.bodySm, color: palette.textSecondary },
      link: {
        ...typography.label,
        color: palette.brand,
        marginTop: space.sm,
      },
    })
  );
}
