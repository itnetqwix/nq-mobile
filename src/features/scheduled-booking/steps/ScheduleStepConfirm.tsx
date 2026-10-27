import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useStaticStyles, useThemeColors } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useActiveCurrency, useCurrencyFormatter } from "../../../lib/intl";
import { PricingBreakdownSummary } from "../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../payments/pricingTypes";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { resolveMixedPortions } from "../../payments/wizardPaymentLogic";
import { Icon, Pill, type IconName } from "@/components/ui";
import { CancellationPolicyCard } from "../components/CancellationPolicyCard";
import {
  ScheduleActionFooter,
  ScheduleInfoChip,
  ScheduleStepHero,
} from "../components/ScheduleStepChrome";
import { AttachedClipsRow, type ClipRow } from "../../booking-core";

type PromoResult = {
  valid: boolean;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
} | null;

type Props = {
  trainerName: string;
  sessionTimeSummary: string;
  trainerTimeLabel: string | null;
  durationMinutes: number;
  expectedPrice: number;
  promoResult: PromoResult;
  promoDiscountAmount?: number;
  promoLabel?: string;
  chargingPrice: number;
  pricingQuote?: PricingQuote | null;
  confirmQuoteLoading?: boolean;
  hourlyRate?: number;
  payableAmount?: number;
  paymentMethod?: "wallet" | "card" | "mixed";
  walletAmount?: number;
  couponCode: string;
  selectedClipIds: string[];
  selectedClips?: ClipRow[];
  isSubmitting: boolean;
  onSubmit: () => void;
};

export function ScheduleStepConfirm({
  trainerName,
  sessionTimeSummary,
  trainerTimeLabel,
  durationMinutes,
  expectedPrice,
  promoResult,
  promoDiscountAmount = 0,
  promoLabel,
  chargingPrice,
  pricingQuote,
  confirmQuoteLoading = false,
  hourlyRate = 0,
  payableAmount,
  paymentMethod,
  walletAmount,
  couponCode,
  selectedClipIds,
  selectedClips = [],
  isSubmitting,
  onSubmit,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const fmt = useCurrencyFormatter();
  const currency = useActiveCurrency();
  const chargeTotal =
    chargeTotalDollars(pricingQuote) ?? (chargingPrice > 0 ? chargingPrice : undefined);
  const mixedSplit =
    paymentMethod === "mixed" && walletAmount != null && chargeTotal != null
      ? resolveMixedPortions(chargeTotal, walletAmount)
      : null;

  const clipsLabel =
    selectedClipIds.length === 0
      ? t("scheduledBooking.confirm.clipsNone")
      : t("scheduledBooking.confirm.clipsCount", { count: selectedClipIds.length });

  return (
    <View testID="schedule-step-confirm" style={styles.root}>
      <ScheduleStepHero
        title={t("scheduledBooking.confirm.title")}
        subtitle={t("scheduledBooking.confirm.subtitle")}
      />

      <View style={styles.summaryBox}>
        <SummaryRow icon="person-outline" label={t("scheduledBooking.confirm.coach")} value={trainerName} />
        <View style={styles.divider} />
        <SummaryRow icon="calendar-outline" label={t("scheduledBooking.confirm.when")} value={sessionTimeSummary} />
        {trainerTimeLabel ? (
          <>
            <View style={styles.divider} />
            <SummaryRow
              icon="globe-outline"
              label={t("scheduledBooking.confirm.trainerTime")}
              value={trainerTimeLabel}
            />
          </>
        ) : null}
        <View style={styles.metaRow}>
          <Pill
            icon="time-outline"
            tone="brand"
            label={t("scheduledBooking.confirm.durationValue", { minutes: durationMinutes })}
          />
          {selectedClipIds.length > 0 ? (
            <Pill icon="videocam-outline" tone="info" label={clipsLabel} />
          ) : null}
          {couponCode.trim() ? (
            <Pill icon="ticket-outline" tone="success" label={couponCode.trim()} />
          ) : null}
        </View>
        <AttachedClipsRow clips={selectedClips} />
      </View>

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
        walletPortionDollars={mixedSplit?.canPayMixed ? mixedSplit.walletPortion : undefined}
        durationMinutes={durationMinutes}
        hourlyRate={hourlyRate}
        quoteLoading={confirmQuoteLoading}
      />
      {mixedSplit?.canPayMixed ? (
        <Text style={styles.mixedPayNote}>
          {t("pricing.breakdown.mixedPayNote", {
            defaultValue: "Paid {{wallet}} from wallet + {{card}} from card.",
            wallet: fmt(mixedSplit.walletPortion, { currency }),
            card: fmt(mixedSplit.cardPortion, { currency }),
          })}
        </Text>
      ) : null}

      <ScheduleInfoChip
        icon="information-circle-outline"
        message={t("scheduledBooking.confirm.pendingNote")}
      />

      <CancellationPolicyCard />

      <ScheduleActionFooter
        testID="schedule-confirm-submit"
        label={t("scheduledBooking.confirm.submit")}
        onPress={onSubmit}
        disabled={isSubmitting}
        loading={isSubmitting}
      />
    </View>
  );
}

function SummaryRow({
  icon,
  label,
  value,
  valueColor,
}: {
  icon: IconName;
  label: string;
  value: string;
  valueColor?: string;
}) {
  const c = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.summaryLine}>
      <View style={styles.summaryIcon}>
        <Icon name={icon} size={16} color={c.brandNavy} />
      </View>
      <Text style={styles.summaryKey}>{label}</Text>
      <Text style={[styles.summaryValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

function useStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      root: { gap: space.lg, paddingBottom: space.md },
      summaryBox: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.md,
        gap: 0,
        borderWidth: 1,
        borderColor: palette.border,
      },
      metaRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.smd },
      divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: palette.border,
        marginVertical: space.smd,
      },
      summaryLine: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
      },
      summaryIcon: {
        width: 22,
        marginTop: space.xxs,
        alignItems: "center",
      },
      summaryKey: {
        ...typography.label,
        color: palette.textMuted,
        width: 84,
      },
      summaryValue: {
        flex: 1,
        ...typography.button,
        color: palette.text,
        lineHeight: 20,
      },
      mixedPayNote: {
        ...typography.bodySm,
        color: palette.textMuted,
        marginTop: -space.sm,
      },
    })
  );
}
