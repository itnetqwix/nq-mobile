import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ConnectedPulse } from "../../../../lib/motion/FadeInView";
import { LoadingSuccessLabel } from "../../../../lib/motion/LoadingSuccessLabel";
import { radii, space, useStaticStyles, useThemeColors } from "../../../../theme";
import { INSTANT_LESSON_DURATIONS } from "../constants";
import { useSharedStepStyles } from "../sharedStepStyles";
import { PricingBreakdownSummary } from "../../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../../payments/pricingTypes";
import { chargeTotalDollars } from "../../../payments/pricingTypes";
import { resolveMixedPortions } from "../../../payments/wizardPaymentLogic";

type PromoResultShape = {
  valid: boolean;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
};

type Props = {
  trainerName: string;
  durationMinutes: number;
  selectedClipIds: string[];
  couponCode: string;
  expectedPrice: number;
  promoResult: PromoResultShape | null;
  promoDiscountAmount?: number;
  promoLabel?: string;
  chargingPrice: number;
  pricingQuote?: PricingQuote | null;
  paymentMethod?: "wallet" | "card" | "mixed";
  walletAmount?: number;
  isSubmitting: boolean;
  onSubmit: () => void;
};

export function WizardStepConfirm({
  trainerName,
  durationMinutes,
  selectedClipIds,
  couponCode,
  expectedPrice,
  promoResult,
  promoDiscountAmount = 0,
  promoLabel,
  chargingPrice,
  pricingQuote,
  paymentMethod,
  walletAmount,
  isSubmitting,
  onSubmit,
}: Props) {
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  const styles = useConfirmStyles();
  const lengthLabel =
    INSTANT_LESSON_DURATIONS.find((d) => d.minutes === durationMinutes)?.label ?? `${durationMinutes} min`;
  const chargeTotal =
    chargeTotalDollars(pricingQuote) ?? (chargingPrice > 0 ? chargingPrice : undefined);
  const mixedSplit =
    paymentMethod === "mixed" && walletAmount != null && chargeTotal != null
      ? resolveMixedPortions(chargeTotal, walletAmount)
      : null;

  return (
    <View style={sharedStepStyles.card}>
      <Text style={sharedStepStyles.sectionTitle}>Review & send</Text>
      <View style={styles.summaryBox}>
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Coach</Text>
          <Text style={styles.summaryValue}>{trainerName}</Text>
        </View>
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Length</Text>
          <Text style={styles.summaryValue}>{lengthLabel}</Text>
        </View>
        <View style={styles.summaryLine}>
          <Text style={styles.summaryKey}>Clips</Text>
          <Text style={styles.summaryValue}>
            {selectedClipIds.length === 0 ? "None" : `${selectedClipIds.length} selected`}
          </Text>
        </View>
        {promoResult?.valid && (promoResult.discount_amount ?? 0) > 0 ? (
          <>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Subtotal</Text>
              <Text style={styles.summaryValue}>${expectedPrice.toFixed(2)}</Text>
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Discount</Text>
              <Text style={[styles.summaryValue, { color: c.success }]}>
                -${(promoResult.discount_amount ?? 0).toFixed(2)}
              </Text>
            </View>
          </>
        ) : null}
        {couponCode.trim() ? (
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>Promo</Text>
            <Text style={styles.summaryValue}>{couponCode.trim()}</Text>
          </View>
        ) : null}
      </View>
      <PricingBreakdownSummary
        sessionSubtotal={expectedPrice}
        pricingQuote={pricingQuote}
        chargeTotal={chargeTotal}
        promoDiscount={
          promoDiscountAmount > 0
            ? promoDiscountAmount
            : promoResult?.valid
              ? promoResult.discount_amount
              : undefined
        }
        promoLabel={promoLabel ?? promoResult?.display_label}
        walletPortionDollars={mixedSplit?.canPayMixed ? mixedSplit.walletPortion : undefined}
      />
      {mixedSplit?.canPayMixed ? (
        <Text style={sharedStepStyles.muted}>
          Paid ${mixedSplit.walletPortion.toFixed(2)} from wallet + $
          {mixedSplit.cardPortion.toFixed(2)} from card.
        </Text>
      ) : null}
      <Text style={sharedStepStyles.muted}>
        We create the instant booking, attach any clips you choose, then send the request to the coach.
      </Text>

      <Pressable
        style={[sharedStepStyles.primaryBtn, isSubmitting && sharedStepStyles.btnDisabled]}
        disabled={isSubmitting}
        onPress={onSubmit}
      >
        {isSubmitting ? (
          <View style={styles.submittingRow}>
            <ConnectedPulse style={styles.confirmIcons}>
              <Ionicons name="checkmark-circle" size={22} color={c.success} />
              <Ionicons name="calendar" size={20} color={c.brandNavy} />
            </ConnectedPulse>
            <LoadingSuccessLabel loading color={c.brandTextOn}>
              <Text style={sharedStepStyles.primaryBtnText}>Send request to coach</Text>
            </LoadingSuccessLabel>
          </View>
        ) : (
          <>
            <Ionicons name="flash" size={18} color={c.brandTextOn} />
            <Text style={sharedStepStyles.primaryBtnText}>Send request to coach</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

function useConfirmStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      summaryBox: {
        backgroundColor: palette.surfaceMuted,
        borderRadius: radii.md,
        padding: space.md,
        gap: 8,
        marginTop: 4,
      },
      summaryLine: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 12,
      },
      summaryKey: { fontSize: 15, fontWeight: "700", color: palette.iconPrimary, width: 76 },
      summaryValue: { flex: 1, fontSize: 15, color: palette.text },
      submittingRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      confirmIcons: { flexDirection: "row", alignItems: "center", gap: 10 },
    })
  );
}
