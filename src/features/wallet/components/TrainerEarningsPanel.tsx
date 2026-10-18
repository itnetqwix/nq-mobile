import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useCurrencyFormatter } from "../../../lib/intl";
import { fetchTrainerEarnings } from "../walletApi";
import { TrainerTipsCard } from "../../tips/TrainerTipsCard";
import { TrainerWithdrawSection } from "./TrainerWithdrawSection";
import { WalletAmountEye } from "./WalletAmountEye";

export function TrainerEarningsPanel() {
  const { t  } = useAppTranslation();
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      card: {
        backgroundColor: c.brandNavy,
        borderRadius: radii.lg,
        padding: space.lg,
        gap: space.sm,
      },
      label: { ...typography.caption, color: c.brandTextOn, opacity: 0.75 },
      amount: { ...typography.amountHero, color: c.brandTextOn },
      sub: { ...typography.bodySm, color: c.brandTextOn, opacity: 0.85 },
    })
  );

  const c = useThemeColors();
  const fmt = useCurrencyFormatter();
  const { data: earnings } = useQuery({
    queryKey: queryKeys.wallet.earnings,
    queryFn: fetchTrainerEarnings,
  });

  const pinSet = Boolean(earnings?.pinSet);
  const currency = earnings?.currency;
  const availableText = fmt(earnings?.balances?.available ?? 0, { currency });
  const pendingRelease = fmt(earnings?.balances?.pending_release ?? 0, { currency });
  const pendingPayout = fmt(earnings?.balances?.pending_payout ?? 0, { currency });

  return (
    <>
    <View style={[styles.card, { gap: space.sm, marginBottom: space.md }]}>
      <Text style={styles.label}>
        {t("wallet.withdraw.availableLabel", { defaultValue: "Available balance" })}
      </Text>
      <WalletAmountEye
        pinSet={pinSet}
        amountText={availableText}
        amountStyle={styles.amount}
        iconColor={c.brandTextOn}
      />
      <Text style={styles.sub}>
        {t("wallet.withdraw.pendingRelease", { defaultValue: "Pending release" })}:{" "}
        {pendingRelease}
      </Text>
      <Text style={styles.sub}>
        {t("wallet.withdraw.pendingPayout", { defaultValue: "Pending payout" })}:{" "}
        {pendingPayout}
      </Text>
    </View>

    <View style={{ marginBottom: space.md }}>
      <TrainerWithdrawSection />
    </View>
    <TrainerTipsCard />
    </>
  );
}
