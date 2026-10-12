import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Avatar, Icon } from "@/components/ui";
import { radii, space, typography, useStaticStyles, useThemeColors } from "../../../../theme";
import { reviewContinueLabel } from "../constants";
import { useSharedStepStyles } from "../../../booking-core/components/sharedStepStyles";
import { PricingBreakdownSummary } from "../../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../../payments/pricingTypes";
import { chargeTotalDollars } from "../../../payments/pricingTypes";
import { RecordingCheckoutToggle } from "../../../booking/RecordingCheckoutToggle";
import type { ClipRow } from "../../instantLessonClipsApi";
import { AttachedClipsRow } from "../../../booking-core/components/ReviewClipChip";
import type { WizardTrainer } from "../types";

type PromoResultShape = {
  valid: boolean;
  discount_amount?: number;
  display_label?: string;
};

type Props = {
  trainer: WizardTrainer;
  trainerName: string;
  durationMinutes: number;
  selectedClipIds: string[];
  selectedClips: ClipRow[];
  expectedPrice: number;
  promoResult: PromoResultShape | null;
  promoDiscountAmount?: number;
  promoLabel?: string;
  pricingQuote?: PricingQuote | null;
  quoteLoading?: boolean;
  hourlyRate?: number;
  payableAmount: number;
  isSubmitting: boolean;
  onContinue: () => void;
  showContinueButton?: boolean;
};

/** Web InstantReviewStep parity — last look before payment. */
export function WizardStepConfirm({
  trainer,
  trainerName,
  durationMinutes,
  selectedClipIds,
  selectedClips,
  expectedPrice,
  promoResult,
  promoDiscountAmount = 0,
  promoLabel,
  pricingQuote,
  quoteLoading = false,
  hourlyRate = 0,
  payableAmount,
  isSubmitting,
  onContinue,
  showContinueButton = true,
}: Props) {
  const c = useThemeColors();
  const shared = useSharedStepStyles();
  const styles = useStyles();
  const [requestTime] = useState(() =>
    new Date().toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  );
  const chargeTotal = chargeTotalDollars(pricingQuote) ?? payableAmount;
  const rows: Array<[string, string]> = [
    ["Session", "Instant lesson"],
    ["Duration", `${durationMinutes} minutes`],
    ["Request time", requestTime || "Now"],
    ["Videos", selectedClipIds.length ? `${selectedClipIds.length} attached` : "None"],
  ];

  return (
    <View testID="wizard-step-confirm" style={shared.card}>
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>REVIEW REQUEST</Text>
          <Text style={styles.headTitle}>Instant lesson request</Text>
        </View>
        <View style={styles.badge}>
          <Icon name="flash" size={11} color={c.warningText} />
          <Text style={styles.badgeText}>INSTANT</Text>
        </View>
      </View>

      <View style={styles.trainerRow}>
        <Avatar user={trainer} name={trainerName} size="md" />
        <View style={{ flex: 1 }}>
          <Text style={styles.trainerName} numberOfLines={1}>
            {trainerName}
          </Text>
          <Text style={shared.mutedSmall}>Your Expert</Text>
        </View>
      </View>

      <View style={{ gap: 10 }}>
        {rows.map(([k, v]) => (
          <View key={k} style={styles.row}>
            <Text style={styles.rowKey}>{k}</Text>
            <Text style={styles.rowValue}>{v}</Text>
          </View>
        ))}
      </View>

      <RecordingCheckoutToggle />

      <AttachedClipsRow clips={selectedClips} />

      <View style={styles.divider} />
      <PricingBreakdownSummary
        sessionSubtotal={expectedPrice}
        pricingQuote={pricingQuote}
        chargeTotal={chargeTotal}
        payableAmount={payableAmount}
        promoDiscount={
          promoDiscountAmount > 0
            ? promoDiscountAmount
            : promoResult?.valid
              ? promoResult.discount_amount
              : undefined
        }
        promoLabel={promoLabel ?? promoResult?.display_label}
        durationMinutes={durationMinutes}
        hourlyRate={hourlyRate}
        quoteLoading={quoteLoading}
      />

      <Text style={shared.mutedSmall}>
        Confirm to continue to secure payment. Your Expert is notified only after payment is
        complete. You can cancel from the waiting screen if they do not accept within 2 minutes.
      </Text>

      {showContinueButton ? (
        <WizardConfirmButton
          pricingQuote={pricingQuote}
          payableAmount={payableAmount}
          quoteLoading={quoteLoading}
          isSubmitting={isSubmitting}
          onContinue={onContinue}
        />
      ) : null}
    </View>
  );
}

export function WizardConfirmButton({
  pricingQuote,
  payableAmount,
  quoteLoading = false,
  isSubmitting,
  onContinue,
  style,
}: Pick<
  Props,
  | "pricingQuote"
  | "payableAmount"
  | "quoteLoading"
  | "isSubmitting"
  | "onContinue"
> & {
  style?: StyleProp<ViewStyle>;
}) {
  const c = useThemeColors();
  const shared = useSharedStepStyles();
  const isFree = payableAmount <= 0;
  const chargeTotal = chargeTotalDollars(pricingQuote) ?? payableAmount;
  const disabled = isSubmitting || (quoteLoading && !isFree);

  return (
    <Pressable
      testID="wizard-confirm-continue"
      style={[shared.primaryBtn, style, disabled && shared.btnDisabled]}
      disabled={disabled}
      onPress={onContinue}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy: isSubmitting }}
    >
      {isSubmitting ? (
        <ActivityIndicator color={c.brandTextOn} />
      ) : (
        <Icon name="flash" size={16} color={c.brandTextOn} />
      )}
      <Text style={shared.primaryBtnText}>
        {reviewContinueLabel(chargeTotal, isFree)}
      </Text>
    </Pressable>
  );
}

function useStyles() {
  return useStaticStyles((p) =>
    StyleSheet.create({
      headRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
      eyebrow: { ...typography.caption, fontSize: 10, fontWeight: "700", letterSpacing: 0.8, color: p.textMuted },
      headTitle: { ...typography.bodyMd, fontWeight: "700", color: p.text, marginTop: 2 },
      badge: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: p.warningSubtle,
      },
      badgeText: {
        ...typography.caption,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 0.6,
        color: p.warningText,
      },
      trainerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surfaceMuted,
      },
      trainerName: { ...typography.bodyMd, fontWeight: "700", color: p.text },
      row: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
      rowKey: { ...typography.caption, fontWeight: "600", color: p.textMuted },
      rowValue: { ...typography.caption, fontWeight: "600", color: p.text, flexShrink: 1, textAlign: "right" },
      divider: { height: StyleSheet.hairlineWidth, backgroundColor: p.border },
    })
  );
}
