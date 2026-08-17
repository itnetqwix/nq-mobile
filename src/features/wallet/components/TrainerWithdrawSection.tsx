import React, { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, TextField } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { useWalletBalance } from "../hooks/useWalletBalance";
import {
  parseWithdrawAmountDollars,
  resolveTrainerPayoutUi,
  withdrawRequiresPin,
} from "../hooks/walletWithdrawFlowLogic";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { PinVerifyModal } from "../security/PinVerifyModal";
import { getPinSessionToken } from "../security/pinSessionStore";
import { requestWithdraw } from "../walletApi";

type Props = {
  showPreference?: boolean;
  onNavigateConnect?: () => void;
};

export function TrainerWithdrawSection({ onNavigateConnect }: Props) {
  const { t } = useAppTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<WalletStackParamList>>();
  const queryClient = useQueryClient();
  const { data: balance } = useWalletBalance();
  const ui = resolveTrainerPayoutUi({
    selfWithdrawEnabled: balance?.selfWithdrawEnabled,
    withdrawEnabled: balance?.withdrawEnabled,
  });
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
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

  const goConnect = () => {
    if (onNavigateConnect) onNavigateConnect();
    else navigation.navigate("StripeConnect");
  };

  const submit = async (pinSessionToken?: string) => {
    const amountMinor = parseWithdrawAmountDollars(amount);
    if (amountMinor == null) {
      Alert.alert(
        t("wallet.withdraw.invalidTitle", { defaultValue: "Amount" }),
        t("wallet.withdraw.invalidBody", { defaultValue: "Enter at least $1.00." })
      );
      return;
    }
    setBusy(true);
    try {
      await requestWithdraw(amountMinor, "bank", pinSessionToken);
      setAmount("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      Alert.alert(
        t("wallet.withdraw.requestedTitle", { defaultValue: "Requested" }),
        t("wallet.withdraw.requestedBody", { defaultValue: "Withdrawal requested." })
      );
    } catch (e: unknown) {
      Alert.alert(
        t("wallet.errorTitle"),
        getApiErrorMessage(e, t("wallet.withdraw.failed", { defaultValue: "Could not withdraw." }))
      );
    } finally {
      setBusy(false);
    }
  };

  const onWithdraw = async () => {
    const amountMinor = parseWithdrawAmountDollars(amount);
    if (amountMinor == null) {
      Alert.alert(
        t("wallet.withdraw.invalidTitle", { defaultValue: "Amount" }),
        t("wallet.withdraw.invalidBody", { defaultValue: "Enter at least $1.00." })
      );
      return;
    }
    if (withdrawRequiresPin(amountMinor)) {
      const existing = await getPinSessionToken();
      if (existing) {
        await submit(existing);
        return;
      }
      setPinOpen(true);
      return;
    }
    await submit();
  };

  if (ui === "connect") {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>
          {t("wallet.connectBankTitle", { defaultValue: "Send to bank" })}
        </Text>
        <Text style={styles.body}>
          {t("wallet.connectBankBody", {
            defaultValue:
              "Connect Stripe to receive earnings in your bank account.",
          })}
        </Text>
        <Button
          label={t("wallet.connectBankCta", { defaultValue: "Connect bank account" })}
          onPress={goConnect}
        />
      </View>
    );
  }

  if (ui === "withdraw") {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>
          {t("wallet.withdraw.title", { defaultValue: "Withdraw" })}
        </Text>
        <Text style={styles.body}>
          {t("wallet.withdraw.bankHint", {
            defaultValue: "Bank payouts usually arrive in 1–3 business days.",
          })}
        </Text>
        <TextField
          label={t("wallet.withdraw.amount", { defaultValue: "Amount" })}
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
        />
        <Button
          label={t("wallet.withdraw.toBank", { defaultValue: "Withdraw to bank" })}
          onPress={() => void onWithdraw()}
          loading={busy}
        />
        <PinVerifyModal
          visible={pinOpen}
          onClose={() => setPinOpen(false)}
          onVerified={(token) => {
            setPinOpen(false);
            void submit(token);
          }}
        />
      </View>
    );
  }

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
