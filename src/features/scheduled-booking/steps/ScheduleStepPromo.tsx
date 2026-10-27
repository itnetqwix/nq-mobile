import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { radii, space, typography, useStaticStyles, useThemeColors } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useActiveCurrency, useCurrencyFormatter } from "../../../lib/intl";
import { haptics } from "../../../lib/haptics";
import { PricingBreakdownSummary } from "../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../payments/pricingTypes";
import { chargeTotalDollars } from "../../payments/pricingTypes";
import { Icon } from "@/components/ui";
import {
  ScheduleActionFooter,
  ScheduleSection,
  ScheduleSessionSummary,
  ScheduleStepHero,
} from "../components/ScheduleStepChrome";

type PromoResult = {
  valid: boolean;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
} | null;

type VisiblePromo = {
  code: string;
  display_label?: string;
  discount_type: string;
  discount_value: number;
};

type Props = {
  couponCode: string;
  onCouponCodeChange: (v: string) => void;
  couponError: string;
  onCouponErrorClear: () => void;
  promoValidating: boolean;
  promoResult: PromoResult;
  onApplyPromo: (code?: string) => void;
  onRemovePromo: () => void;
  visiblePromos: VisiblePromo[];
  expectedPrice: number;
  payableAmount?: number;
  durationMinutes?: number;
  hourlyRate?: number;
  pricingQuote?: PricingQuote | null;
  quoteLoading?: boolean;
  promoDiscountAmount?: number;
  promoLabel?: string;
  sessionTimeSummary?: string;
  onNext: () => void;
  onSkip: () => void;
  stepTransitioning?: boolean;
};

export function ScheduleStepPromo({
  couponCode,
  onCouponCodeChange,
  couponError,
  onCouponErrorClear,
  promoValidating,
  promoResult,
  onApplyPromo,
  onRemovePromo,
  visiblePromos,
  expectedPrice,
  payableAmount,
  durationMinutes,
  hourlyRate = 0,
  pricingQuote,
  quoteLoading = false,
  promoDiscountAmount = 0,
  promoLabel,
  sessionTimeSummary,
  onNext,
  onSkip,
  stepTransitioning = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const fmt = useCurrencyFormatter();
  const currency = useActiveCurrency();

  const appliedTotal = promoResult?.final_amount ?? expectedPrice;

  const promoChipLabel = (p: VisiblePromo) =>
    p.display_label ||
    (p.discount_type === "percentage"
      ? t("scheduledBooking.promo.percentOff", { value: p.discount_value })
      : t("scheduledBooking.promo.amountOff", {
          value: fmt(p.discount_value, { currency }),
        }));

  return (
    <View testID="schedule-step-promo" style={styles.root}>
      <ScheduleStepHero
        title={t("scheduledBooking.promo.title")}
        subtitle={t("scheduledBooking.promo.subtitle")}
        badge={t("scheduledBooking.promo.optional")}
      />

      {sessionTimeSummary ? (
        <ScheduleSessionSummary
          icon="calendar-outline"
          value={sessionTimeSummary}
          hint={`${t("scheduledBooking.promo.sessionSubtotal")}: ${fmt(expectedPrice, { currency })}`}
        />
      ) : (
        <ScheduleSessionSummary
          icon="cash-outline"
          value={`${t("scheduledBooking.promo.sessionSubtotal")}: ${fmt(expectedPrice, { currency })}`}
        />
      )}

      {visiblePromos.length > 0 ? (
        <ScheduleSection title={t("scheduledBooking.promo.availableTitle")}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.promoList}>
            {visiblePromos.map((p) => {
              const selected = couponCode.trim().toUpperCase() === p.code.toUpperCase();
              return (
                <Pressable
                  key={p.code}
                  style={[styles.promoChip, selected && styles.promoChipOn]}
                  onPress={() => {
                    onCouponCodeChange(p.code);
                    onCouponErrorClear();
                    if (!promoResult) onApplyPromo(p.code);
                  }}
                  disabled={promoValidating || !!promoResult}
                  accessibilityRole="button"
                  accessibilityHint={t("scheduledBooking.promo.tapToApply")}
                >
                  <Text style={[styles.promoChipCode, selected && styles.promoChipCodeOn]}>{p.code}</Text>
                  <Text style={[styles.promoChipLabel, selected && styles.promoChipLabelOn]}>
                    {promoChipLabel(p)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </ScheduleSection>
      ) : null}

      <ScheduleSection title={t("scheduledBooking.promo.enterCode")}>
        <View style={styles.inputCard}>
          <View style={styles.promoRow}>
            <TextInput
              value={couponCode}
              onChangeText={(text) => {
                onCouponCodeChange(text);
                onCouponErrorClear();
              }}
              editable={!promoResult}
              placeholder={t("scheduledBooking.promo.placeholder")}
              placeholderTextColor={c.textMuted}
              style={[styles.input, couponError ? styles.inputError : null]}
              autoCapitalize="characters"
              accessibilityLabel={t("scheduledBooking.promo.placeholder")}
            />
            {promoResult ? (
              <Pressable
                style={styles.applyBtn}
                onPress={onRemovePromo}
                accessibilityRole="button"
                accessibilityLabel={t("scheduledBooking.promo.remove")}
              >
                <Text style={styles.applyBtnText}>{t("scheduledBooking.promo.remove")}</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.applyBtn, promoValidating && styles.applyBtnDisabled]}
                onPress={() => {
                  haptics.press();
                  onApplyPromo();
                }}
                disabled={promoValidating}
                accessibilityRole="button"
                accessibilityLabel={t("scheduledBooking.promo.apply")}
                accessibilityState={{ disabled: promoValidating, busy: promoValidating }}
              >
                {promoValidating ? (
                  <ActivityIndicator color={c.brandTextOn} size="small" />
                ) : (
                  <Text style={styles.applyBtnText}>{t("scheduledBooking.promo.apply")}</Text>
                )}
              </Pressable>
            )}
          </View>
          {couponError ? <Text style={styles.errorText}>{couponError}</Text> : null}
          {promoResult?.valid ? (
            <View style={styles.successRow}>
              <Icon name="checkmark-circle" size={18} color={c.success} />
              <Text style={styles.successText}>
              {promoResult.display_label
                ? t("scheduledBooking.promo.appliedWithLabel", {
                    total: fmt(appliedTotal, { currency }),
                    label: promoResult.display_label,
                  })
                : t("scheduledBooking.promo.applied", {
                    total: fmt(appliedTotal, { currency }),
                  })}
              </Text>
            </View>
          ) : null}
        </View>
      </ScheduleSection>

      {expectedPrice > 0 ? (
        <PricingBreakdownSummary
          sessionSubtotal={expectedPrice}
          pricingQuote={pricingQuote}
          chargeTotal={chargeTotalDollars(pricingQuote) ?? expectedPrice}
          payableAmount={payableAmount}
          promoDiscount={
            promoDiscountAmount > 0
              ? promoDiscountAmount
              : promoResult?.valid && (promoResult.discount_amount ?? 0) > 0
                ? promoResult.discount_amount
                : undefined
          }
          promoLabel={promoLabel ?? promoResult?.display_label}
          durationMinutes={durationMinutes}
          hourlyRate={hourlyRate}
          quoteLoading={quoteLoading || promoValidating}
        />
      ) : null}

      <ScheduleActionFooter
        testID="schedule-promo-continue"
        label={t("scheduledBooking.promo.continue")}
        onPress={onNext}
        loading={stepTransitioning}
      />

      <Pressable
        testID="schedule-promo-skip"
        style={styles.skipBtn}
        onPress={onSkip}
        disabled={stepTransitioning || promoValidating}
        accessibilityRole="button"
      >
        <Text style={styles.skipText}>{t("scheduledBooking.promo.skip")}</Text>
      </Pressable>
    </View>
  );
}

function useStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      root: { gap: space.lg, paddingBottom: space.md },
      inputCard: {
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      promoRow: { flexDirection: "row", gap: space.sm, alignItems: "center" },
      input: {
        flex: 1,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        padding: space.md,
        backgroundColor: palette.input,
        color: palette.text,
        ...typography.bodyLgStrong,
      },
      inputError: { borderColor: palette.danger },
      applyBtn: {
        backgroundColor: palette.brandNavy,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        minWidth: 88,
        alignItems: "center",
      },
      applyBtnDisabled: { opacity: 0.6 },
      applyBtnText: { color: palette.brandTextOn, fontWeight: "700" },
      errorText: { ...typography.bodySm, color: palette.danger, },
      successRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      successText: { color: palette.success, fontWeight: "600", flex: 1 },
      promoList: { gap: space.sm, paddingVertical: space.xs },
      promoChip: {
        paddingVertical: space.smd,
        paddingHorizontal: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1.5,
        borderColor: palette.border,
        minWidth: 120,
      },
      promoChipOn: {
        backgroundColor: palette.brandNavy,
        borderColor: palette.brandNavy,
      },
      promoChipCode: { ...typography.subtitle, color: palette.text, },
      promoChipCodeOn: { color: palette.brandTextOn },
      promoChipLabel: { ...typography.caption, color: palette.textMuted, marginTop: space.xs },
      promoChipLabelOn: { color: palette.brandTextOn + "CC" },
      policyCard: {
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.xs,
      },
      policyTitle: { ...typography.label, color: palette.text },
      policyRow: { flexDirection: "row", gap: space.xs },
      policyBullet: { ...typography.bodySm, color: palette.textMuted },
      policyText: { ...typography.bodySm, color: palette.textMuted, flex: 1, lineHeight: 19 },
      skipBtn: {
        alignItems: "center",
        paddingVertical: space.sm,
      },
      skipText: {
        ...typography.label,
        color: palette.textMuted,
      },
    })
  );
}
