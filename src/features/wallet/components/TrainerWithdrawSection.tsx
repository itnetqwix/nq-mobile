import React, { useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { PinVerifyModal } from "../security/PinVerifyModal";
import { fetchStripeConnectStatus } from "../stripeConnectApi";
import {
  fetchWalletConfig,
  fetchTrainerEarnings,
  requestWithdraw,
  updatePayoutPreference,
} from "../walletApi";
import {
  parseWithdrawAmountDollars,
  validateBankWithdrawPrereq,
  withdrawRequiresPin,
} from "../hooks/walletWithdrawFlowLogic";

type Props = {
  /** When true, show payout preference chips above the withdraw form. */
  showPreference?: boolean;
  onNavigateConnect?: () => void;
};

export function TrainerWithdrawSection({ showPreference = true, onNavigateConnect }: Props) {
  const { t  } = useAppTranslation();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pendingWithdraw, setPendingWithdraw] = useState<{
    amountMinor: number;
    method: "bank" | "wallet_internal";
  } | null>(null);

  const { data: earnings } = useQuery({
    queryKey: queryKeys.wallet.earnings,
    queryFn: fetchTrainerEarnings,
  });
  const { data: config } = useQuery({
    queryKey: queryKeys.wallet.config,
    queryFn: () => fetchWalletConfig(),
    staleTime: 300_000,
  });
  const { data: connect } = useQuery({
    queryKey: queryKeys.wallet.stripeConnect,
    queryFn: fetchStripeConnectStatus,
    retry: 1,
  });

  const preference = earnings?.payoutPreference ?? "wallet_fast";

  const handlePreference = async (pref: "wallet_fast" | "bank_standard") => {
    try {
      await updatePayoutPreference(pref);
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      Alert.alert(
        t("wallet.withdraw.preferenceSavedTitle", { defaultValue: "Saved" }),
        pref === "wallet_fast"
          ? t("wallet.withdraw.fastWalletHint", {
              defaultValue: "Fast wallet settlement (~24h after session clearance).",
            })
          : t("wallet.withdraw.bankHint", {
              defaultValue: "Bank payout (typically 7–10 business days).",
            })
      );
    } catch (e: unknown) {
      Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e));
    }
  };

  const submitWithdraw = async (
    amountMinor: number,
    method: "bank" | "wallet_internal",
    pinSessionToken?: string
  ) => {
    try {
      await requestWithdraw(amountMinor, method, pinSessionToken);
      Alert.alert(
        t("wallet.withdraw.submittedTitle", { defaultValue: "Submitted" }),
        t("wallet.withdraw.submittedBody", { defaultValue: "Withdrawal request submitted." })
      );
      setWithdrawAmount("");
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
    } catch (e: unknown) {
      Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e));
    }
  };

  const handleWithdraw = () => {
    const amountMinor = parseWithdrawAmountDollars(withdrawAmount);
    if (amountMinor == null) {
      Alert.alert(
        t("wallet.withdraw.invalidTitle", { defaultValue: "Invalid amount" }),
        t("wallet.withdraw.invalidBody", { defaultValue: "Enter a valid withdrawal amount (minimum $1)." })
      );
      return;
    }

    const method = preference === "bank_standard" ? "bank" : "wallet_internal";
    if (method === "bank") {
      const connectErr = validateBankWithdrawPrereq(connect?.complete);
      if (connectErr) {
        Alert.alert(
          t("wallet.withdraw.connectRequiredTitle", { defaultValue: "Bank account required" }),
          t("wallet.withdraw.connectRequiredBody", { defaultValue: connectErr }),
          onNavigateConnect
            ? [
                { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
                {
                  text: t("wallet.withdraw.connectCta", { defaultValue: "Connect bank" }),
                  onPress: onNavigateConnect,
                },
              ]
            : undefined
        );
        return;
      }
    }

    if (withdrawRequiresPin(amountMinor, config?.stepUpThresholdMinor)) {
      if (!earnings?.pinSet) {
        Alert.alert(
          t("wallet.withdraw.pinRequiredTitle", { defaultValue: "Wallet PIN required" }),
          t("wallet.withdraw.pinRequiredBody", {
            defaultValue:
              "Withdrawals of $100 or more require a 6-digit wallet PIN. Set one under Wallet → Security.",
          })
        );
        return;
      }
      setPendingWithdraw({ amountMinor, method });
      setPinModalOpen(true);
      return;
    }

    void submitWithdraw(amountMinor, method);
  };

  return (
    <>
      {showPreference ? (
        <>
          <Text style={styles.section}>
            {t("wallet.withdraw.preferenceTitle", { defaultValue: "Payout preference" })}
          </Text>
          <View style={styles.chips}>
            <Button
              label={t("wallet.withdraw.fastWallet", { defaultValue: "Fast wallet" })}
              onPress={() => void handlePreference("wallet_fast")}
              variant={preference === "wallet_fast" ? "primary" : "secondary"}
            />
            <Button
              label={t("wallet.withdraw.bank", { defaultValue: "Bank" })}
              onPress={() => void handlePreference("bank_standard")}
              variant={preference === "bank_standard" ? "primary" : "secondary"}
            />
          </View>
        </>
      ) : null}

      <Text style={styles.section}>
        {t("wallet.withdraw.title", { defaultValue: "Withdraw" })}
      </Text>
      <TextInput
        style={styles.input}
        keyboardType="decimal-pad"
        placeholder={t("wallet.withdraw.amountPlaceholder", { defaultValue: "Amount (USD)" })}
        value={withdrawAmount}
        onChangeText={setWithdrawAmount}
      />
      <Button
        label={t("wallet.withdraw.submit", { defaultValue: "Request withdrawal" })}
        onPress={handleWithdraw}
        fullWidth
      />

      <PinVerifyModal
        visible={pinModalOpen}
        title={t("wallet.withdraw.pinModalTitle", { defaultValue: "Confirm withdrawal" })}
        onClose={() => {
          setPinModalOpen(false);
          setPendingWithdraw(null);
        }}
        onVerified={(token) => {
          setPinModalOpen(false);
          const pending = pendingWithdraw;
          setPendingWithdraw(null);
          if (pending) void submitWithdraw(pending.amountMinor, pending.method, token);
        }}
      />
    </>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      section: { ...typography.subtitle, marginTop: space.md, fontWeight: "600", color: c.text },
      chips: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
      input: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radii.md,
        padding: space.md,
        backgroundColor: c.surface,
        marginTop: space.sm,
        marginBottom: space.sm,
      },
    })
  );
}
