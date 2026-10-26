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
import { Avatar, Icon, type IconName } from "@/components/ui";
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
  const isFree = payableAmount <= 0;
  const totalLabel = isFree ? "Free" : `$${chargeTotal.toFixed(2)}`;
  const rows: Array<[IconName, string, string]> = [
    ["flash-outline", "Session", "Instant lesson"],
    ["time-outline", "Duration", `${durationMinutes} minutes`],
    ["calendar-outline", "Request time", requestTime || "Now"],
    [
      "videocam-outline",
      "Videos",
      selectedClipIds.length ? `${selectedClipIds.length} attached` : "None",
    ],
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

      <View style={styles.hero}>
        <Avatar user={trainer} name={trainerName} size="md" />
        <View style={{ flex: 1 }}>
          <Text style={styles.trainerName} numberOfLines={1}>
            {trainerName}
          </Text>
          <Text style={shared.mutedSmall}>Your Expert</Text>
        </View>
        <View
          style={styles.totalBox}
          accessible
          accessibilityLabel={`Total ${totalLabel}`}
        >
          <Text style={styles.totalCaption}>TOTAL</Text>
          <Text style={styles.totalValue}>{quoteLoading && !isFree ? "…" : totalLabel}</Text>
        </View>
      </View>

      <View style={styles.details}>
        {rows.map(([icon, k, v], i) => (
          <View key={k} style={[styles.row, i > 0 && styles.rowDivider]}>
            <View style={styles.rowIcon}>
              <Icon name={icon} size={15} color={c.brand} />
            </View>
            <Text style={styles.rowKey}>{k}</Text>
            <Text style={styles.rowValue}>{v}</Text>
          </View>
        ))}
      </View>

      <AttachedClipsRow clips={selectedClips} />

      <RecordingCheckoutToggle />

      <Text style={styles.sectionLabel}>PRICE DETAILS</Text>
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

      <View style={styles.note} accessibilityRole="text">
        <View style={styles.noteIcon}>
          <Icon name="shield-checkmark-outline" size={16} color={c.brand} />
        </View>
        <Text style={[shared.mutedSmall, styles.noteText]}>
          {payableAmount <= 0
            ? "Your Expert is notified as soon as you send this request. You can cancel from the waiting screen if they do not accept within 2 minutes."
            : "Confirm to continue to secure payment. Your Expert is notified only after payment is complete. You can cancel from the waiting screen if they do not accept within 2 minutes."}
        </Text>
      </View>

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
      hero: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.sm + 2,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surfaceMuted,
      },
      totalBox: {
        alignItems: "flex-end",
        paddingLeft: space.sm,
      },
      totalCaption: {
        ...typography.caption,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 0.8,
        color: p.textMuted,
      },
      totalValue: { ...typography.titleSm, fontWeight: "800", color: p.brand },
      trainerName: { ...typography.bodyMd, fontWeight: "700", color: p.text },
      details: {
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surfaceElevated,
        paddingHorizontal: space.md,
      },
      row: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        gap: space.sm,
        minHeight: 48,
        paddingVertical: 10,
      },
      rowIcon: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: p.brandSubtle,
      },
      rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border },
      rowKey: { ...typography.bodyMd, color: p.textMuted, flex: 1 },
      rowValue: { ...typography.bodyMd, fontWeight: "600", color: p.text, flexShrink: 1, textAlign: "right" },
      sectionLabel: {
        ...typography.caption,
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 0.8,
        color: p.textMuted,
        marginTop: space.xs,
      },
      note: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginTop: space.xs,
        padding: space.sm + 2,
        borderRadius: radii.md,
        backgroundColor: p.brandSubtle,
      },
      noteIcon: { marginTop: 1 },
      noteText: { flex: 1, color: p.textSecondary },
    })
  );
}
