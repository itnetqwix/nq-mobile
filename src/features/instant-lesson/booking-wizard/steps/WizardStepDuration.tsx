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
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { INSTANT_LESSON_DURATIONS } from "../constants";
import { useSharedStepStyles } from "../../../booking-core/components/sharedStepStyles";
import { PricingBreakdownSummary } from "../../../payments/PricingBreakdownSummary";
import type { PricingQuote } from "../../../payments/pricingTypes";
import { chargeTotalDollars } from "../../../payments/pricingTypes";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Icon } from "@/components/ui";

type PromoResult = {
  valid: boolean;
  discount_type?: string;
  discount_value?: number;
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
  durationMinutes: number;
  onDurationChange: (minutes: number) => void;
  couponCode: string;
  onCouponCodeChange: (value: string) => void;
  couponError: string;
  onCouponErrorClear: () => void;
  onNext: () => void;
  promoValidating?: boolean;
  promoResult?: PromoResult;
  onApplyPromo?: () => void;
  onRemovePromo?: () => void;
  visiblePromos?: VisiblePromo[];
  expectedPrice?: number;
  durationPreviewQuote?: PricingQuote | null;
  durationQuoteLoading?: boolean;
  hourlyRate?: number;
  payableAmount?: number;
  eligibility?: { eligible: boolean; reasons: string[]; totalWindowMinutes?: number } | null;
  eligibilityLoading?: boolean;
  /** First step fills the sheet — no page scroll, Next stays on screen. */
  fitScreen?: boolean;
};

export function WizardStepDuration({
  durationMinutes,
  onDurationChange,
  couponCode,
  onCouponCodeChange,
  couponError,
  onCouponErrorClear,
  onNext,
  promoValidating,
  promoResult,
  onApplyPromo,
  onRemovePromo,
  visiblePromos = [],
  expectedPrice = 0,
  durationPreviewQuote,
  durationQuoteLoading = false,
  hourlyRate = 0,
  payableAmount,
  eligibility,
  eligibilityLoading,
  fitScreen = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  const styles = useDurationStyles();

  const nextButton = (
    <Pressable
      style={[
        sharedStepStyles.primaryBtn,
        fitScreen && styles.fitNext,
        eligibility && !eligibility.eligible ? sharedStepStyles.btnDisabled : null,
      ]}
      onPress={onNext}
      disabled={Boolean(eligibility && !eligibility.eligible)}
    >
      <Text style={sharedStepStyles.primaryBtnText}>{t("instantLesson.wizard.next")}</Text>
      <Icon name="arrow-forward" size={18} color={c.brandTextOn} />
    </Pressable>
  );

  return (
    <View style={[sharedStepStyles.card, fitScreen && styles.fitCard]}>
      <View style={fitScreen ? styles.fitBody : styles.formBody}>
      <Text style={sharedStepStyles.sectionTitle}>{t("instantLesson.wizard.durationTitle")}</Text>
      <View style={[styles.durationGrid, fitScreen && styles.durationGridFit]}>
        {INSTANT_LESSON_DURATIONS.map((opt) => {
          const on = durationMinutes === opt.minutes;
          return (
            <Pressable
              key={opt.minutes}
              style={[styles.durationTile, fitScreen && styles.durationTileFit, on && styles.durationTileOn]}
              onPress={() => onDurationChange(opt.minutes)}
            >
              <Text
                style={[styles.durationLabel, on && styles.durationLabelOn]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {eligibilityLoading ? (
        <ActivityIndicator color={c.brandNavy} style={{ marginVertical: space.sm }} />
      ) : eligibility && !eligibility.eligible ? (
        <View style={styles.eligibilityBox}>
          <Text style={styles.eligibilityTitle}>{t("instantLesson.wizard.notAvailable")}</Text>
          {eligibility.reasons.map((r) => (
            <Text key={r} style={styles.eligibilityReason}>
              • {r}
            </Text>
          ))}
        </View>
      ) : eligibility?.eligible && eligibility.totalWindowMinutes ? (
        <Text style={styles.eligibilityOk}>
          {t("instantLesson.wizard.coachAvailable", { minutes: durationMinutes })}
        </Text>
      ) : null}

      <Text style={[sharedStepStyles.sectionTitle, fitScreen ? styles.promoTitleFit : styles.promoTitle]}>
        {t("instantLesson.wizard.promoTitle")}
      </Text>
      <View style={styles.promoRow}>
        <TextInput
          value={couponCode}
          onChangeText={(value) => {
            onCouponCodeChange(value);
            onCouponErrorClear();
          }}
          editable={!promoResult}
          placeholder={t("instantLesson.wizard.promoPlaceholder")}
          placeholderTextColor={c.textMuted}
          style={[
            styles.input,
            { flex: 1 },
            fitScreen && styles.inputFit,
            couponError ? styles.inputError : null,
            promoResult ? styles.inputSuccess : null,
          ]}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={50}
        />
        {promoResult ? (
          <Pressable style={styles.removeBtn} onPress={onRemovePromo}>
            <Text style={styles.removeBtnText}>{t("instantLesson.wizard.remove")}</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.applyBtn, (!couponCode.trim() || promoValidating) && styles.applyBtnDisabled]}
            onPress={() => onApplyPromo?.()}
            disabled={!couponCode.trim() || promoValidating}
          >
            {promoValidating ? (
              <ActivityIndicator size="small" color={c.brandTextOn} />
            ) : (
              <Text style={styles.applyBtnText}>{t("instantLesson.wizard.apply")}</Text>
            )}
          </Pressable>
        )}
      </View>
      {!!couponError && <Text style={styles.errorText}>{couponError}</Text>}

      {promoResult && !fitScreen && (
        <View style={styles.discountCard}>
          <View style={styles.discountRow}>
            <Text style={styles.discountLabel}>{t("instantLesson.wizard.originalPrice")}</Text>
            <Text style={[styles.discountLabel, styles.discountPrice]}>
              ${expectedPrice.toFixed(2)}
            </Text>
          </View>
          <View style={styles.discountRow}>
            <Text style={styles.discountGreen} numberOfLines={1} ellipsizeMode="tail">
              {t("instantLesson.wizard.discount", {
                label: promoResult.display_label || couponCode,
              })}
            </Text>
            <Text style={[styles.discountGreen, styles.discountPrice]}>
              -${promoResult.discount_amount?.toFixed(2)}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.discountRow}>
            <Text style={styles.discountFinal}>{t("instantLesson.wizard.finalPrice")}</Text>
            <Text style={[styles.discountFinal, styles.discountPrice]}>
              ${promoResult.final_amount?.toFixed(2)}
            </Text>
          </View>
        </View>
      )}

      {visiblePromos.length > 0 && !promoResult && (
        <View style={[styles.availableSection, fitScreen && styles.availableSectionFit]}>
          <Text style={styles.availableTitle}>{t("instantLesson.wizard.availablePromos")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.availableScroll}>
            {visiblePromos.map((p) => (
              <Pressable
                key={p.code}
                style={[styles.promoChip, couponCode === p.code && styles.promoChipActive]}
                onPress={() => onCouponCodeChange(p.code)}
              >
                <Text style={styles.promoChipText}>
                  {p.code}{" "}
                  {p.discount_type === "percentage"
                    ? t("instantLesson.wizard.percentOff", { value: p.discount_value })
                    : t("instantLesson.wizard.amountOff", { value: p.discount_value })}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {expectedPrice > 0 ? (
        <PricingBreakdownSummary
          sessionSubtotal={expectedPrice}
          pricingQuote={durationPreviewQuote}
          chargeTotal={chargeTotalDollars(durationPreviewQuote) ?? expectedPrice}
          payableAmount={payableAmount}
          promoDiscount={
            promoResult?.valid && Number(promoResult.discount_amount) > 0
              ? Number(promoResult.discount_amount)
              : undefined
          }
          promoLabel={promoResult?.display_label}
          durationMinutes={durationMinutes}
          hourlyRate={hourlyRate}
          quoteLoading={durationQuoteLoading || !!promoValidating}
          dense={fitScreen}
        />
      ) : null}

      </View>
      {nextButton}
    </View>
  );
}

function useDurationStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      durationGrid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      durationGridFit: { flexWrap: "nowrap" },
      fitCard: { flex: 1, padding: space.md, gap: space.xs },
      formBody: { gap: space.sm },
      fitBody: { flex: 1, justifyContent: "flex-start", gap: space.sm },
      fitNext: { marginTop: space.sm },
      durationTile: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.pill,
        borderWidth: 1.5,
        borderColor: palette.iconPrimary,
        alignItems: "center",
        backgroundColor: palette.surfaceElevated,
        minWidth: 56,
      },
      durationTileFit: {
        flex: 1,
        minWidth: 0,
        minHeight: 44,
        paddingHorizontal: space.sm,
        paddingVertical: space.smd,
      },
      durationTileOn: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandNavy,
      },
      durationLabel: { ...typography.labelStrong, color: palette.iconPrimary },
      durationLabelOn: { color: palette.brandTextOn },
      promoTitle: { marginTop: space.md },
      promoTitleFit: { marginTop: space.sm },
      promoRow: { flexDirection: "row", gap: space.sm, alignItems: "center" },
      input: {
        ...typography.bodyMd,
        flex: 1,
        borderWidth: 2,
        borderColor: palette.borderStrong,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        color: palette.text,
        backgroundColor: palette.input,
      },
      inputFit: { paddingVertical: space.sm, minHeight: 44 },
      inputError: { borderColor: palette.danger },
      inputSuccess: { borderColor: palette.success },
      errorText: { ...typography.bodySm, color: palette.danger, marginTop: space.xs },
      applyBtn: {
        backgroundColor: palette.brandNavy,
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        borderRadius: radii.md,
        justifyContent: "center",
        alignItems: "center",
      },
      applyBtnDisabled: { opacity: 0.5 },
      applyBtnText: { color: palette.brandTextOn, ...typography.bodyMdStrong },
      removeBtn: {
        backgroundColor: palette.danger,
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        borderRadius: radii.md,
        justifyContent: "center",
        alignItems: "center",
      },
      removeBtnText: { color: palette.dangerTextOn, ...typography.bodyMdStrong },
      discountCard: {
        marginTop: space.smd,
        padding: space.smd,
        backgroundColor: palette.successSubtle,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.success,
      },
      discountRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: space.xs,
        gap: space.sm,
      },
      discountLabel: { ...typography.bodyMd, flex: 1, color: palette.textMuted, },
      discountGreen: { flex: 1, color: palette.success, ...typography.bodyMdStrong },
      discountPrice: { flex: 0, flexShrink: 0, textAlign: "right", minWidth: 64 },
      divider: { height: 1, backgroundColor: palette.success, marginVertical: space.sm },
      discountFinal: { color: palette.iconPrimary, ...typography.bodyLgStrong },
      availableSection: { marginTop: space.smd },
      availableSectionFit: { marginTop: space.xs },
      availableTitle: {
        ...typography.label,
        color: palette.textMuted,
        marginBottom: space.sm,
      },
      availableScroll: { gap: space.sm },
      promoChip: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: 20,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: palette.iconPrimary,
        backgroundColor: palette.surfaceMuted,
      },
      promoChipActive: { backgroundColor: palette.brandSubtle },
      promoChipText: { ...typography.label, color: palette.iconPrimary },
      eligibilityBox: {
        marginTop: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.dangerSubtle,
        borderWidth: 1,
        borderColor: palette.danger,
      },
      eligibilityTitle: { fontWeight: "700", color: palette.danger, marginBottom: space.sm },
      eligibilityReason: { ...typography.bodySm, color: palette.text, marginBottom: space.xs },
      eligibilityOk: {
        marginTop: space.sm,
        ...typography.captionStrong,
        color: palette.success,
      },
    })
  );
}
