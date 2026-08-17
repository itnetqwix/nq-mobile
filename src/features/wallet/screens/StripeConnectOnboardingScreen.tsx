import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React, { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Card, ScreenContainer } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useWalletBalance } from "../hooks/useWalletBalance";
import { resolveTrainerPayoutUi } from "../hooks/walletWithdrawFlowLogic";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { createStripeConnectOnboardingUrl, fetchStripeConnectStatus } from "../stripeConnectApi";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";

type Props = NativeStackScreenProps<WalletStackParamList, "StripeConnect">;

export function StripeConnectOnboardingScreen({ navigation }: Props) {
  const { t } = useAppTranslation();
  useShellHeaderTitle(t("wallet.stripeConnectTitle", { defaultValue: "Bank payouts" }));
  const c = useThemeColors();
  const { data: balance } = useWalletBalance();
  const ui = resolveTrainerPayoutUi({
    selfWithdrawEnabled: balance?.selfWithdrawEnabled,
    withdrawEnabled: balance?.withdrawEnabled,
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      scroll: { padding: space.lg, gap: space.lg },
      title: { ...typography.titleMd, color: palette.text, fontWeight: "700" },
      body: { ...typography.body, color: palette.textSecondary, lineHeight: 22, marginTop: space.sm },
    })
  );

  const startOnboarding = async () => {
    setBusy(true);
    try {
      const url = await createStripeConnectOnboardingUrl();
      if (!url) throw new Error("Stripe did not return an onboarding link.");
      await Linking.openURL(url);
    } catch (e: unknown) {
      setStatus(
        getApiErrorMessage(e, t("wallet.connectFailed", { defaultValue: "Could not start bank onboarding." }))
      );
    } finally {
      setBusy(false);
    }
  };

  const refreshStatus = async () => {
    setBusy(true);
    try {
      const s = await fetchStripeConnectStatus();
      setStatus(s.message || (s.complete ? "Bank payouts are ready." : "Onboarding is not complete yet."));
    } catch (e: unknown) {
      setStatus(getApiErrorMessage(e, "Could not check bank status."));
    } finally {
      setBusy(false);
    }
  };

  if (ui === "stay") {
    return (
      <ScreenContainer scroll contentStyle={styles.scroll} background={c.background}>
        <FadeInView index={0}>
          <Card variant="outlined" padding="lg">
            <Text style={styles.title}>
              {t("wallet.earningsStayTitle", { defaultValue: "Earnings stay in your wallet" })}
            </Text>
            <Text style={styles.body}>
              {t("wallet.earningsStayBody", {
                defaultValue:
                  "Lesson earnings stay in your NetQwix wallet after clearance. Bank payouts are not offered yet.",
              })}
            </Text>
            <View style={{ marginTop: space.lg }}>
              <Button
                label={t("common.done", { defaultValue: "Done" })}
                onPress={() => navigation.goBack()}
              />
            </View>
          </Card>
        </FadeInView>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll contentStyle={styles.scroll} background={c.background}>
      <FadeInView index={0}>
        <Card variant="outlined" padding="lg">
          <Text style={styles.title}>
            {t("wallet.connectBankTitle", { defaultValue: "Connect your bank" })}
          </Text>
          <Text style={styles.body}>
            {t("wallet.connectBankScreenBody", {
              defaultValue:
                "Stripe collects your payout details. Come back here after you finish and refresh status.",
            })}
          </Text>
          {status ? <Text style={[styles.body, { marginTop: space.md }]}>{status}</Text> : null}
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              label={t("wallet.connectBankCta", { defaultValue: "Connect bank account" })}
              onPress={() => void startOnboarding()}
              loading={busy}
            />
            <Button
              label={t("wallet.connectRefresh", { defaultValue: "Refresh status" })}
              variant="secondary"
              onPress={() => void refreshStatus()}
              disabled={busy}
            />
            <Button
              label={t("common.done", { defaultValue: "Done" })}
              variant="secondary"
              onPress={() => navigation.goBack()}
            />
          </View>
        </Card>
      </FadeInView>
    </ScreenContainer>
  );
}
