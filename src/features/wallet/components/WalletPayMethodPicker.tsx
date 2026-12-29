import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Icon, PressableScale } from "../../../components/ui";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useCurrencyFormatter } from "../../../lib/intl";
import type { computeWalletPaymentOption } from "../hooks/walletPaymentOptionLogic";

export type CheckoutPayMethod = "wallet" | "card";

type Props = {
  method: CheckoutPayMethod;
  onChange: (method: CheckoutPayMethod) => void;
  option: ReturnType<typeof computeWalletPaymentOption>;
  currency: string;
  payableAmount: number;
  walletPayEnabled: boolean;
};

export function WalletPayMethodPicker({
  method,
  onChange,
  option,
  currency,
  payableAmount,
  walletPayEnabled,
}: Props) {
  const c = useThemeColors();
  const fmt = useCurrencyFormatter();
  const styles = usePickerStyles();

  if (!walletPayEnabled || payableAmount <= 0) return null;

  const walletDisabled = !option.canPayWithWallet;

  return (
    <View style={styles.root}>
      <Text style={styles.heading}>Choose payment method</Text>
      <Text style={styles.subheading}>
        Wallet pays the full amount. Card checkout supports debit, credit, and express pay.
      </Text>

      <PressableScale
        haptic="select"
        pressedScale={0.985}
        style={[styles.option, method === "wallet" && styles.optionSelected, walletDisabled && styles.optionDisabled]}
        onPress={() => !walletDisabled && onChange("wallet")}
        disabled={walletDisabled}
        accessibilityRole="radio"
        accessibilityState={{ selected: method === "wallet", disabled: walletDisabled }}
        accessibilityLabel={`Wallet, ${fmt(option.available, { currency })} available`}
      >
        <View style={styles.optionRow}>
          <View style={styles.optionBody}>
            <View style={styles.optionTitleRow}>
              <Icon
                name="wallet-outline"
                size={18}
                color={method === "wallet" ? c.brandTextOn : c.text}
              />
              <Text style={[styles.optionTitle, method === "wallet" && styles.optionSelectedText]} numberOfLines={1}>Wallet</Text>
            </View>
            <Text style={[styles.optionMeta, method === "wallet" && styles.optionSelectedMeta]} numberOfLines={2}>
              Available balance: {fmt(option.available, { currency })}
            </Text>
          </View>
          {option.canPayWithWallet ? (
            <View style={[styles.badge, method === "wallet" ? styles.badgeOnSelected : styles.badgeReady]}>
              <Text style={[styles.badgeText, method === "wallet" ? styles.badgeTextOnSelected : styles.badgeTextReady]}>
                Ready
              </Text>
            </View>
          ) : option.shortfall > 0 ? (
            <View style={styles.badgeShortfall}>
              <Text style={styles.badgeTextShortfall}>
                Need {fmt(option.shortfall, { currency })}
              </Text>
            </View>
          ) : null}
        </View>
      </PressableScale>

      <PressableScale
        haptic="select"
        pressedScale={0.985}
        style={[styles.option, method === "card" && styles.optionCardSelected]}
        onPress={() => onChange("card")}
        accessibilityRole="radio"
        accessibilityState={{ selected: method === "card" }}
        accessibilityLabel="Card and express pay"
      >
        <View style={styles.optionRow}>
          <View style={styles.optionBody}>
            <View style={styles.optionTitleRow}>
              <Icon
                name="card-outline"
                size={18}
                color={method === "card" ? c.brandTextOn : c.text}
              />
              <Text style={[styles.optionTitle, method === "card" && styles.optionCardSelectedText]} numberOfLines={1}>
                Card and express pay
              </Text>
            </View>
            <Text style={[styles.optionMeta, method === "card" && styles.optionCardSelectedMeta]}>
              {Platform.OS === "ios" ? "Debit, credit, and Apple Pay" : "Debit, credit, and Google Pay"}
            </Text>
          </View>
          <View style={[styles.badge, method === "card" ? styles.badgeOnCardSelected : styles.badgeRecommended]}>
            <Text
              style={[
                styles.badgeText,
                method === "card" ? styles.badgeTextOnCardSelected : styles.badgeTextRecommended,
              ]}
            >
              Recommended
            </Text>
          </View>
        </View>
      </PressableScale>
    </View>
  );
}

function usePickerStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { gap: space.sm, marginTop: space.sm },
      heading: { ...typography.bodyMdStrong, color: c.text },
      subheading: { ...typography.caption, color: c.textMuted, lineHeight: 16 },
      option: {
        borderRadius: radii.xl,
        borderWidth: 1.5,
        borderColor: c.border,
        backgroundColor: c.surfaceElevated,
        padding: space.md,
      },
      optionSelected: {
        borderColor: c.brandNavy,
        backgroundColor: c.brandNavy,
      },
      optionCardSelected: {
        borderColor: c.text,
        backgroundColor: c.text,
      },
      optionDisabled: { opacity: 0.55 },
      optionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
      optionBody: { flex: 1, gap: 4 },
      optionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
      optionTitle: { ...typography.labelStrong, color: c.text },
      optionSelectedText: { color: c.brandTextOn },
      optionCardSelectedText: { color: c.brandTextOn },
      optionMeta: { ...typography.caption, color: c.textMuted },
      optionSelectedMeta: { color: c.brandTextOn, opacity: 0.85 },
      optionCardSelectedMeta: { color: c.brandTextOn, opacity: 0.85 },
      badge: {
        borderRadius: radii.pill,
        paddingHorizontal: 8,
        paddingVertical: 4,
      },
      badgeReady: { backgroundColor: c.successSubtle },
      badgeRecommended: { backgroundColor: c.brandSubtle },
      badgeOnSelected: { backgroundColor: "rgba(255,255,255,0.15)" },
      badgeOnCardSelected: { backgroundColor: "rgba(255,255,255,0.15)" },
      badgeShortfall: {
        borderRadius: radii.pill,
        paddingHorizontal: 8,
        paddingVertical: 4,
        backgroundColor: c.warningSubtle,
      },
      badgeText: { ...typography.micro, textTransform: "uppercase", letterSpacing: 0.3 },
      badgeTextReady: { color: c.success },
      badgeTextRecommended: { color: c.brandNavy },
      badgeTextOnSelected: { color: c.brandTextOn },
      badgeTextOnCardSelected: { color: c.brandTextOn },
      badgeTextShortfall: { ...typography.micro, color: c.warning },
    })
  );
}
