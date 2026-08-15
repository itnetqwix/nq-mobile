import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../../theme";

type Props = {
  showPreference?: boolean;
  onNavigateConnect?: () => void;
};

/** Wallet-first: self-service cash-out is closed until bank Connect ships. */
export function TrainerWithdrawSection(_props: Props) {
  const { t } = useAppTranslation();
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: c.border,
        padding: space.md,
        gap: space.sm,
      },
      title: { ...typography.bodyMd, fontWeight: "700", color: c.text },
      body: { ...typography.bodySm, color: c.textSecondary, lineHeight: 20 },
    })
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {t("wallet.earningsStayTitle", { defaultValue: "Your earnings" })}
      </Text>
      <Text style={styles.body}>
        {t("wallet.earningsStayBody", {
          defaultValue:
            "Lesson earnings stay in your NetQwix wallet after clearance. Bank payouts are not offered yet — there is nothing to withdraw.",
        })}
      </Text>
    </View>
  );
}
