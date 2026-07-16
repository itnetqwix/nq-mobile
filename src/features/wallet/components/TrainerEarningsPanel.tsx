import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useCurrencyFormatter } from "../../../lib/intl";
import { fetchTrainerEarnings } from "../walletApi";
import { TrainerWithdrawSection } from "./TrainerWithdrawSection";

export function TrainerEarningsPanel({
  onNavigateConnect,
}: {
  onNavigateConnect?: () => void;
}) {
  const { t  } = useAppTranslation();
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.lg,
        borderWidth: 1,
        borderColor: c.border,
        gap: space.sm,
      },
      label: { ...typography.caption, color: c.textMuted },
      amount: { fontSize: 32, fontWeight: "700", color: c.text },
      sub: { ...typography.bodySm, color: c.textMuted },
    })
  );

  const fmt = useCurrencyFormatter();
  const { data: earnings } = useQuery({
    queryKey: queryKeys.wallet.earnings,
    queryFn: fetchTrainerEarnings,
  });

  return (
    <View style={styles.card}>
      <Text style={styles.label}>
        {t("wallet.withdraw.availableLabel", { defaultValue: "Available to withdraw" })}
      </Text>
      <Text style={styles.amount}>
        {fmt(earnings?.balances?.available ?? 0, { currency: earnings?.currency })}
      </Text>
      <Text style={styles.sub}>
        {t("wallet.withdraw.pendingRelease", { defaultValue: "Pending release" })}:{" "}
        {fmt(earnings?.balances?.pending_release ?? 0, { currency: earnings?.currency })}
      </Text>
      <Text style={styles.sub}>
        {t("wallet.withdraw.pendingPayout", { defaultValue: "Pending payout" })}:{" "}
        {fmt(earnings?.balances?.pending_payout ?? 0, { currency: earnings?.currency })}
      </Text>

      <TrainerWithdrawSection showPreference onNavigateConnect={onNavigateConnect} />
    </View>
  );
}
