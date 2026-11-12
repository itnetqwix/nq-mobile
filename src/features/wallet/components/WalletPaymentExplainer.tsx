import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemedStyles } from "../../../theme";
import { IconTile, SettingsAccordion, type IconName } from "../../../components/ui";

type Item = {
  icon: IconName;
  title: string;
  text: string;
};

/**
 * Trainee-facing copy for how wallet balance, escrow, PIN, and refunds work.
 */
export function WalletPaymentExplainer() {
  const { t  } = useAppTranslation();
  const styles = useStyles();

  const items: Item[] = [
    {
      icon: "shield-checkmark-outline",
      title: t("wallet.explainer.escrowTitle", { defaultValue: "Escrow protection" }),
      text: t("wallet.explainer.escrowText", {
        defaultValue:
          "Lesson payments are held in escrow until the session ends. Your Expert is paid after clearance, whether or not you leave a review.",
      }),
    },
    {
      icon: "lock-closed-outline",
      title: t("wallet.explainer.pinTitle", { defaultValue: "Wallet PIN" }),
      text: t("wallet.explainer.pinText", {
        defaultValue:
          "Set a PIN under Wallet security for larger payments and withdrawals. You may be asked to verify before booking or topping up.",
      }),
    },
    {
      icon: "return-down-back-outline",
      title: t("wallet.explainer.refundTitle", { defaultValue: "Cancellations & refunds" }),
      text: t("wallet.explainer.refundText", {
        defaultValue: "If an expert declines or you cancel before confirmation, funds return to your wallet or card automatically. Track status in Activity.",
      }),
    },
  ];

  return (
    <SettingsAccordion
      tone="blue"
      icon="information-circle-outline"
      label={t("wallet.explainer.heading", { defaultValue: "How payments work" })}
      summary={t("wallet.explainer.summary", { defaultValue: "Escrow, PIN and refunds" })}
      collapsible
      dividerInset={space.md}
    >
      {items.map((item) => (
        <View key={item.title} style={styles.row}>
          <IconTile name={item.icon} size="sm" />
          <View style={styles.rowText}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.text}>{item.text}</Text>
          </View>
        </View>
      ))}
    </SettingsAccordion>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        gap: space.smd,
        alignItems: "flex-start",
        padding: space.md,
      },
      rowText: { flex: 1, minWidth: 0 },
      title: { ...typography.bodyMdStrong, color: palette.text },
      text: { ...typography.bodySm, color: palette.textMuted, marginTop: 2 },
    })
  );
}
