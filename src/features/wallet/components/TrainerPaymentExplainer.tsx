import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemedStyles } from "../../../theme";
import { IconTile, SettingsAccordion } from "../../../components/ui";

/**
 * Trainer-facing copy for earnings, escrow release, refunds, and payouts.
 */
export function TrainerPaymentExplainer() {
  const { t  } = useAppTranslation();
  const styles = useStyles();

  const items = [
    {
      icon: "hourglass-outline" as const,
      title: t("wallet.trainerExplainer.escrowTitle", { defaultValue: "Session escrow" }),
      text: t("wallet.trainerExplainer.escrowText", {
        defaultValue: "Enthusiast payments sit in escrow until the lesson ends. A review is not required. After clearance, funds move to your available balance.",
      }),
    },
    {
      icon: "return-down-back-outline" as const,
      title: t("wallet.trainerExplainer.refundTitle", { defaultValue: "Cancellations" }),
      text: t("wallet.trainerExplainer.refundText", {
        defaultValue: "If you decline or a session is cancelled before it starts, the enthusiast is refunded automatically from escrow.",
      }),
    },
    {
      icon: "cash-outline" as const,
      title: t("wallet.trainerExplainer.payoutTitle", { defaultValue: "Getting paid" }),
      text: t("wallet.trainerExplainer.payoutText", {
        defaultValue:
          "After the lesson ends and the clearance window passes, earnings land in your wallet or transfer to your connected bank/debit via Stripe, based on your payout preference in Wallet. A review is not required.",
      }),
    },
  ];

  return (
    <SettingsAccordion
      tone="blue"
      icon="information-circle-outline"
      label={t("wallet.trainerExplainer.heading", { defaultValue: "How you get paid" })}
      summary={t("wallet.trainerExplainer.summary", { defaultValue: "Escrow, cancellations and payouts" })}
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
      row: { flexDirection: "row", gap: space.smd, alignItems: "flex-start", padding: space.md },
      rowText: { flex: 1, minWidth: 0 },
      title: { ...typography.bodyMdStrong, color: palette.text },
      text: { ...typography.bodySm, color: palette.textMuted, marginTop: 2 },
    })
  );
}
