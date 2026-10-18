import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, ConfirmSheet, TextField } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { notify } from "../../../lib/ui/notify";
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
import { requestWithdraw, updatePayoutPreference } from "../walletApi";
import {
  estimateBankWithdrawFeeMinor,
  resolveWithdrawFeeRegion,
} from "../lib/estimateBankWithdrawFee";
import { useCurrencyFormatter } from "../../../lib/intl";

type Props = {
  showPreference?: boolean;
  onNavigateConnect?: () => void;
};

type Pref = "wallet_fast" | "bank_standard";

export function TrainerWithdrawSection({
  showPreference = true,
  onNavigateConnect,
}: Props) {
  const { t } = useAppTranslation();
  const fmt = useCurrencyFormatter();
  const navigation = useNavigation<NativeStackNavigationProp<WalletStackParamList>>();
  const queryClient = useQueryClient();
  const { data: balance } = useWalletBalance();
  const ui = resolveTrainerPayoutUi({
    selfWithdrawEnabled: balance?.selfWithdrawEnabled,
    withdrawEnabled: balance?.withdrawEnabled,
    bankPayoutReady: balance?.bankPayoutReady,
  });
  const preference: Pref =
    balance?.payoutPreference === "bank_standard" ? "bank_standard" : "wallet_fast";
  const bankReady = Boolean(balance?.bankPayoutReady || balance?.withdrawEnabled);
  const currency = balance?.currency || "USD";
  const region = resolveWithdrawFeeRegion(currency);
  const availableMinor =
    balance?.balances?.available_minor ??
    Math.round((balance?.balances?.available ?? 0) * 100);

  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefBusy, setPrefBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [connectPromptVisible, setConnectPromptVisible] = useState(false);
  const [pinPromptVisible, setPinPromptVisible] = useState(false);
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
      prefRow: { flexDirection: "row", gap: space.sm },
      prefBtn: {
        flex: 1,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: c.border,
        padding: space.sm,
        gap: 4,
      },
      prefBtnActive: {
        borderColor: c.brand,
        backgroundColor: c.surface,
      },
      prefTitle: { ...typography.bodySm, fontWeight: "700", color: c.text },
      prefHint: { ...typography.caption, color: c.textSecondary },
      feeRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: space.sm,
      },
      feeLabel: { ...typography.caption, color: c.textSecondary },
      feeValue: { ...typography.caption, fontWeight: "700", color: c.text },
      feeNet: { ...typography.bodySm, fontWeight: "700", color: c.brand },
      fieldError: { ...typography.caption, color: c.danger, fontWeight: "600" },
    })
  );

  const withdrawQuote = useMemo(() => {
    const amountMinor = parseWithdrawAmountDollars(amount);
    if (amountMinor == null) return null;
    return estimateBankWithdrawFeeMinor(amountMinor, region);
  }, [amount, region]);

  const fullQuote = useMemo(
    () => estimateBankWithdrawFeeMinor(availableMinor, region),
    [availableMinor, region]
  );

  const goConnect = () => {
    if (onNavigateConnect) onNavigateConnect();
    else navigation.navigate("StripeConnect");
  };

  const setPreference = async (next: Pref) => {
    if (next === preference) return;
    if (next === "bank_standard" && !bankReady) {
      setConnectPromptVisible(true);
      return;
    }
    setPrefBusy(true);
    try {
      await updatePayoutPreference(next);
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      notify.success(
        next === "bank_standard"
          ? t("wallet.pref.bankBody", {
              defaultValue:
                "New lesson earnings will go to your bank after clearance.",
            })
          : t("wallet.pref.walletBody", {
              defaultValue: "New lesson earnings will stay in your NetQwix wallet.",
            })
      );
    } catch (e: unknown) {
      notify.error(
        getApiErrorMessage(
          e,
          t("wallet.pref.failed", { defaultValue: "Could not update preference." })
        )
      );
    } finally {
      setPrefBusy(false);
    }
  };

  const invalidAmountMessage = t("wallet.withdraw.invalidBody", { defaultValue: "Enter at least $1.00." });

  const submit = async (pinSessionToken?: string) => {
    const amountMinor = parseWithdrawAmountDollars(amount);
    if (amountMinor == null) {
      setAmountError(invalidAmountMessage);
      return;
    }
    setBusy(true);
    try {
      await requestWithdraw(amountMinor, "bank", pinSessionToken);
      setAmount("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      notify.success(t("wallet.withdraw.requestedBody", { defaultValue: "Withdrawal requested." }));
    } catch (e: unknown) {
      notify.error(
        getApiErrorMessage(e, t("wallet.withdraw.failed", { defaultValue: "Could not withdraw." }))
      );
    } finally {
      setBusy(false);
    }
  };

  const onWithdraw = async () => {
    const amountMinor = parseWithdrawAmountDollars(amount);
    if (amountMinor == null) {
      setAmountError(invalidAmountMessage);
      return;
    }
    if (
      withdrawRequiresPin(amountMinor, {
        method: "bank",
        pinSet: balance?.pinSet,
      })
    ) {
      if (balance?.pinSet === false) {
        setPinPromptVisible(true);
        return;
      }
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

  const sharedSheets = (
    <>
      <ConfirmSheet
        visible={connectPromptVisible}
        title={t("wallet.pref.connectFirstTitle", { defaultValue: "Connect bank" })}
        description={t("wallet.pref.connectFirstBody", {
          defaultValue: "Connect your Stripe payout account before choosing bank transfers.",
        })}
        confirmLabel={t("wallet.connectBankCta", { defaultValue: "Connect bank account" })}
        cancelLabel={t("common.cancel", { defaultValue: "Cancel" })}
        onConfirm={() => {
          setConnectPromptVisible(false);
          goConnect();
        }}
        onCancel={() => setConnectPromptVisible(false)}
      />
      <ConfirmSheet
        visible={pinPromptVisible}
        title={t("wallet.pinAlertTitle")}
        description={t("wallet.withdrawPinSetupBody", {
          defaultValue: "Set your wallet PIN in Wallet security before withdrawing.",
        })}
        confirmLabel={t("wallet.security", { defaultValue: "Wallet security" })}
        cancelLabel={t("common.cancel", { defaultValue: "Cancel" })}
        onConfirm={() => {
          setPinPromptVisible(false);
          navigation.navigate("WalletSecurity");
        }}
        onCancel={() => setPinPromptVisible(false)}
      />
    </>
  );

  const preferenceCard = showPreference ? (
    <View style={styles.card}>
      <Text style={styles.title}>
        {t("wallet.pref.title", { defaultValue: "Where new earnings go" })}
      </Text>
      <Text style={styles.body}>
        {t("wallet.pref.body", {
          defaultValue:
            "After escrow clears, choose wallet (fast) or bank/debit via Stripe. Switching does not move money already in your wallet.",
        })}
      </Text>
      <View style={styles.prefRow}>
        <Pressable
          disabled={prefBusy}
          onPress={() => void setPreference("wallet_fast")}
          style={[styles.prefBtn, preference === "wallet_fast" && styles.prefBtnActive]}
        >
          <Text style={styles.prefTitle}>
            {t("wallet.pref.wallet", { defaultValue: "NetQwix wallet" })}
          </Text>
          <Text style={styles.prefHint}>
            {t("wallet.pref.walletHint", {
              defaultValue:
                "Lands after escrow release — typically same day funds clear. No bank fee until you withdraw.",
            })}
          </Text>
        </Pressable>
        <Pressable
          disabled={prefBusy}
          onPress={() => void setPreference("bank_standard")}
          style={[styles.prefBtn, preference === "bank_standard" && styles.prefBtnActive]}
        >
          <Text style={styles.prefTitle}>
            {t("wallet.pref.bank", {
              defaultValue: "Bank or debit card (via Stripe)",
            })}
          </Text>
          <Text style={styles.prefHint}>
            {bankReady
              ? t("wallet.pref.bankHintReady", {
                  defaultValue:
                    "Cleared earnings transfer on release. Stripe usually pays out in 1–3 business days.",
                })
              : t("wallet.pref.bankHintConnect", {
                  defaultValue:
                    "Connect Stripe once, then choose this path. Payouts usually arrive in 1–3 business days.",
                })}
          </Text>
        </Pressable>
      </View>
      <Text style={styles.prefHint}>
        {t("wallet.pref.switchBack", {
          defaultValue:
            "Switch back to wallet anytime. Teaching works without Connect. Apple Pay / PayPal / Amazon Pay are pay-in only — settlement is wallet or bank/debit via Stripe.",
        })}
      </Text>
    </View>
  ) : null;

  if (ui === "connect") {
    return (
      <View style={{ gap: space.md }}>
        {preferenceCard}
        {sharedSheets}
        <View style={styles.card}>
          <Text style={styles.title}>
            {t("wallet.connectBankTitle", { defaultValue: "Send to bank" })}
          </Text>
          <Text style={styles.body}>
            {t("wallet.connectBankBody", {
              defaultValue:
                "Connect a bank or debit card via Stripe to receive cleared earnings there. Stripe payouts usually arrive in 1–3 business days after transfer. You can keep using your NetQwix wallet anytime.",
            })}
          </Text>
          <Button
            label={t("wallet.connectBankCta", {
              defaultValue: "Connect bank or debit card",
            })}
            onPress={goConnect}
          />
        </View>
      </View>
    );
  }

  if (ui === "withdraw") {
    return (
      <View style={{ gap: space.md }}>
        {preferenceCard}
        {sharedSheets}
        <View style={styles.card}>
          <Text style={styles.title}>
            {t("wallet.withdraw.title", { defaultValue: "Withdraw from wallet" })}
          </Text>
          <Text style={styles.body}>
            {t("wallet.withdraw.bankHint", {
              defaultValue:
                "Bank payouts usually arrive in 1–3 business days. A processing fee is deducted (about 0.25% + $0.25 in the US).",
            })}
          </Text>
          {availableMinor > 0 ? (
            <Text style={styles.prefHint}>
              {t("wallet.withdraw.fullExample", {
                defaultValue: `Full balance: fee ${fmt(fullQuote.feeMinor / 100, { currency })} → you receive ${fmt(fullQuote.netMinor / 100, { currency })}`,
              })}
            </Text>
          ) : null}
          <TextField
            label={t("wallet.withdraw.amount", { defaultValue: "Amount" })}
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={(v) => {
              setAmountError(null);
              setAmount(v);
            }}
            placeholder="0.00"
          />
          {amountError ? <Text style={styles.fieldError}>{amountError}</Text> : null}
          {withdrawQuote ? (
            <View style={{ gap: 4 }}>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>
                  {t("wallet.withdraw.fee", { defaultValue: "Processing fee" })}
                </Text>
                <Text style={styles.feeValue}>
                  {fmt(withdrawQuote.feeMinor / 100, { currency })}
                </Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>
                  {t("wallet.withdraw.youReceive", { defaultValue: "You receive" })}
                </Text>
                <Text style={styles.feeNet}>
                  {fmt(withdrawQuote.netMinor / 100, { currency })}
                </Text>
              </View>
            </View>
          ) : null}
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
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      {preferenceCard}
      {sharedSheets}
      <View style={styles.card}>
        <Text style={styles.title}>
          {t("wallet.payoutConnectedTitle", {
            defaultValue: "Payout account connected",
          })}
        </Text>
        <Text style={styles.body}>
          {t("wallet.payoutConnectedBody", {
            defaultValue:
              "New lesson earnings follow your preference above. Manual withdraw from wallet may be limited in this environment — bank-preference earnings still settle via Stripe on release.",
          })}
        </Text>
        <Button
          label={t("wallet.connectBankUpdateCta", {
            defaultValue: "Update bank details",
          })}
          variant="secondary"
          onPress={goConnect}
        />
      </View>
    </View>
  );
}
