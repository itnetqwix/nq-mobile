import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useStripe } from "@stripe/stripe-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Icon } from "../../components/ui";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { newIdempotencyKey } from "../../lib/idempotency";
import { STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../config/env";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { useWalletBalance } from "../wallet/hooks/useWalletBalance";
import { verifyWalletPin } from "../wallet/walletApi";
import {
  confirmSessionTip,
  createSessionTip,
  fetchTipQuote,
  formatMinor,
  type TipFundingSource,
  type TipQuote,
} from "./tipsApi";
import { KeyboardLiftView } from "../../components/ui/KeyboardLiftView";

type Props = {
  visible: boolean;
  sessionId: string;
  trainerName?: string;
  onClose: () => void;
  onTipped?: () => void;
};

/** Tip a trainer after a completed session. Cap, fees and presets all come from the server quote. */
export function TipSheet({ visible, sessionId, trainerName, onClose, onTipped }: Props) {
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const { data: balance } = useWalletBalance(visible);

  const [quote, setQuote] = useState<TipQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [amountMinor, setAmountMinor] = useState(0);
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState<TipFundingSource>("card");
  const [pin, setPin] = useState("");
  const [breakdown, setBreakdown] = useState<TipQuote["breakdown"]>();
  const [amountError, setAmountError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(newIdempotencyKey("tip"));

  useEffect(() => {
    if (!visible) return;
    setQuote(null);
    setQuoteError(null);
    setAmountMinor(0);
    setCustom("");
    setPin("");
    keyRef.current = newIdempotencyKey("tip");
    fetchTipQuote({ sessionId })
      .then(setQuote)
      .catch((e) => setQuoteError(getApiErrorMessage(e, "Tipping is not available.")));
  }, [visible, sessionId]);

  const walletMinor = balance?.balances?.available_minor ?? 0;
  const walletOk = !!balance?.pinSet && walletMinor >= amountMinor && amountMinor > 0;
  useEffect(() => {
    if (method === "wallet" && !walletOk) setMethod("card");
  }, [method, walletOk]);

  useEffect(() => {
    setBreakdown(undefined);
    setAmountError(null);
    if (!amountMinor || !visible) return;
    const t = setTimeout(() => {
      fetchTipQuote({ sessionId, amountMinor, fundingSource: method })
        .then((q) => setBreakdown(q.breakdown))
        .catch((e) => setAmountError(getApiErrorMessage(e, "Invalid amount.")));
    }, 250);
    return () => clearTimeout(t);
  }, [sessionId, amountMinor, method, visible]);

  const pickCustom = (v: string) => {
    const clean = v.replace(/[^0-9.]/g, "");
    setCustom(clean);
    const n = Math.round(Number(clean) * 100);
    setAmountMinor(Number.isFinite(n) && n > 0 ? n : 0);
  };

  const currency = quote?.currency || "USD";
  const canSubmit =
    !!quote &&
    amountMinor >= quote.minTipMinor &&
    amountMinor <= quote.remainingMinor &&
    !amountError &&
    (method === "card" || /^\d{6}$/.test(pin));

  const payByCard = async (tipId: string, clientSecret: string) => {
    const { error: initErr } = await initPaymentSheet({
      paymentIntentClientSecret: clientSecret,
      merchantDisplayName: "NetQwix",
      allowsDelayedPaymentMethods: false,
      returnURL: "netqwix://session-tip",
      applePay:
        Platform.OS === "ios" && !!STRIPE_APPLE_MERCHANT_IDENTIFIER
          ? { merchantCountryCode: "US" }
          : undefined,
      googlePay:
        Platform.OS === "android" ? { merchantCountryCode: "US", testEnv: __DEV__ } : undefined,
    });
    if (initErr) throw new Error(initErr.message);
    const { error: payErr } = await presentPaymentSheet();
    if (payErr) {
      if (payErr.code === "Canceled") return false;
      throw new Error(payErr.message);
    }
    const done = await confirmSessionTip(tipId);
    return done.status === "succeeded";
  };

  const submit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    try {
      let pinSessionToken: string | undefined;
      if (method === "wallet") pinSessionToken = (await verifyWalletPin(pin)).pinSessionToken;
      const tip = await createSessionTip(
        { sessionId, amountMinor, fundingSource: method, pinSessionToken },
        keyRef.current
      );
      let ok = tip.status === "succeeded";
      if (method === "card" && tip.client_secret) ok = await payByCard(tip.id, tip.client_secret);
      if (ok) {
        Alert.alert("Tip sent", "Thank you for supporting your Expert!");
        onTipped?.();
        onClose();
      }
    } catch (e) {
      Alert.alert("Could not send tip", getApiErrorMessage(e, "Please try again."));
      keyRef.current = newIdempotencyKey("tip");
    } finally {
      setBusy(false);
    }
  };

  const tooLow = quote && quote.remainingMinor < quote.minTipMinor;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLiftView style={{ flex: 1 }}>
        <Pressable style={overlay.backdrop} onPress={onClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(space.lg, insets.bottom + space.sm) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Send a tip</Text>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
                <Icon name="close" size={24} color={c.textMuted} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
              {quoteError ? (
                <Text style={styles.muted}>{quoteError}</Text>
              ) : !quote ? (
                <ActivityIndicator color={c.brandNavy} />
              ) : tooLow ? (
                <Text style={styles.muted}>
                  You have reached the {quote.maxPercentOfSession}% tip limit for this session.
                </Text>
              ) : (
                <>
                  <Text style={styles.muted}>
                    Say thanks to {trainerName || "your Expert"}. You can add up to{" "}
                    {formatMinor(quote.remainingMinor, currency)} ({quote.maxPercentOfSession}% of
                    the session fee).
                  </Text>
                  <View style={styles.presets}>
                    {quote.presets.map((p) => {
                      const on = amountMinor === p.amountMinor && !custom;
                      return (
                        <Pressable
                          key={p.percent}
                          onPress={() => {
                            setCustom("");
                            setAmountMinor(p.amountMinor);
                          }}
                          style={[styles.chip, on && styles.chipOn]}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>
                            {formatMinor(p.amountMinor, currency)} · {p.percent}%
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={custom}
                    onChangeText={pickCustom}
                    placeholder="Custom amount"
                    placeholderTextColor={c.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                  {amountError ? <Text style={styles.error}>{amountError}</Text> : null}

                  <View style={styles.presets}>
                    <Pressable
                      onPress={() => setMethod("card")}
                      style={[styles.chip, method === "card" && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, method === "card" && styles.chipTextOn]}>
                        {Platform.OS === "ios" ? "Card · Apple Pay" : "Card · Google Pay"}
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={!walletOk}
                      onPress={() => setMethod("wallet")}
                      style={[styles.chip, method === "wallet" && styles.chipOn, !walletOk && { opacity: 0.4 }]}
                    >
                      <Text style={[styles.chipText, method === "wallet" && styles.chipTextOn]}>
                        Wallet ({formatMinor(walletMinor, currency)})
                      </Text>
                    </Pressable>
                  </View>
                  {method === "wallet" ? (
                    <TextInput
                      value={pin}
                      onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))}
                      placeholder="Wallet PIN"
                      placeholderTextColor={c.textMuted}
                      keyboardType="number-pad"
                      secureTextEntry
                      maxLength={6}
                      style={styles.input}
                    />
                  ) : null}

                  {amountMinor > 0 && breakdown ? (
                    <View style={styles.breakdown}>
                      <Line label="Tip" value={formatMinor(breakdown.tipMinor, currency)} styles={styles} />
                      {breakdown.processingFeeMinor > 0 ? (
                        <Line
                          label="Payment processing fee"
                          value={formatMinor(breakdown.processingFeeMinor, currency)}
                          styles={styles}
                        />
                      ) : null}
                      <Line
                        label="Total"
                        value={formatMinor(breakdown.chargeTotalMinor, currency)}
                        styles={styles}
                        strong
                      />
                    </View>
                  ) : null}

                  <Button
                    label={method === "card" ? "Continue to payment" : "Send tip"}
                    onPress={submit}
                    disabled={!canSubmit || busy}
                    loading={busy}
                  />
                </>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardLiftView>
    </Modal>
  );
}

function Line({
  label,
  value,
  styles,
  strong,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof useStyles>;
  strong?: boolean;
}) {
  return (
    <View style={styles.line}>
      <Text style={[styles.lineText, strong && styles.lineStrong]}>{label}</Text>
      <Text style={[styles.lineText, strong && styles.lineStrong]}>{value}</Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      sheet: {
        backgroundColor: c.background,
        borderTopLeftRadius: radii.lg,
        borderTopRightRadius: radii.lg,
        padding: space.lg,
        maxHeight: "90%",
      },
      header: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: space.md,
      },
      title: { ...typography.titleSm, color: c.text },
      muted: { ...typography.bodySm, color: c.textMuted },
      error: { ...typography.caption, color: c.danger },
      presets: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      chip: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.md,
        backgroundColor: c.surfaceElevated,
        borderWidth: 1,
        borderColor: c.border,
      },
      chipOn: { backgroundColor: c.brandNavy, borderColor: c.brandNavy },
      chipText: { ...typography.caption, color: c.text },
      chipTextOn: { color: "#fff" },
      input: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radii.md,
        padding: space.md,
        color: c.text,
        backgroundColor: c.surfaceElevated,
      },
      breakdown: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        gap: 4,
      },
      line: { flexDirection: "row", justifyContent: "space-between" },
      lineText: { ...typography.caption, color: c.text },
      lineStrong: { fontWeight: "700" },
    })
  );
}
