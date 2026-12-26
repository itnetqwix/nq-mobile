import React from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { EarningsCardSkeleton } from "../../../components/ui";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useCurrencyFormatter } from "../../../lib/intl";
import { fetchTrainerEarnings } from "../walletApi";
import { EarningsTrendsCard } from "../components/EarningsTrendsCard";
import { TrainerWithdrawSection } from "../components/TrainerWithdrawSection";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

type Props = NativeStackScreenProps<WalletStackParamList, "TrainerEarnings">;

export function TrainerEarningsScreen(_props: Props) {
  const { t  } = useAppTranslation();
  useShellHeaderTitle(t("wallet.earningsTrends", { defaultValue: "Earnings & trends" }));
  const styles = useStyles();
  const fmt = useCurrencyFormatter();
  const { data: earnings, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.wallet.earnings,
    queryFn: fetchTrainerEarnings,
  });

  if (isError && !earnings) {
    return <ErrorState onRetry={() => void refetch()} />;
  }

  if (isLoading) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.content}>
        <EarningsCardSkeleton />
      </ScrollView>
    );
  }

  return (
    <KeyboardLiftView style={styles.root}>
      <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.card}>
          <Text style={styles.label}>
            {t("wallet.withdraw.availableLabel", { defaultValue: "Available balance" })}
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
        </View>

        <EarningsTrendsCard />

        <TrainerWithdrawSection />
      </ScrollView>
    </KeyboardLiftView>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.background },
      content: { padding: space.lg, gap: space.md },
      card: {
        backgroundColor: c.brandNavy,
        borderRadius: radii.lg,
        padding: space.lg,
      },
      label: { ...typography.label, color: c.brandTextOn, opacity: 0.75 },
      amount: { ...typography.amountHero, color: c.brandTextOn },
      sub: { ...typography.bodySm, color: c.brandTextOn, opacity: 0.85, marginTop: space.sm },
    })
  );
}
