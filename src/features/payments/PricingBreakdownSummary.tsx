import React from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, useStaticStyles, useThemeColors } from "../../theme";
import { useActiveCurrency, useCurrencyFormatter } from "../../lib/intl";
import type { PricingQuote } from "./pricingTypes";
import {
  feeRowsFromQuote,
  promoDiscountFromQuote,
  resolveBreakdownTotal,
} from "./pricingTypes";
import { pricingChargeInfoI18nKey } from "./pricingChargeInfo";
import { Icon } from "@/components/ui";

type Props = {
  sessionSubtotal: number;
  pricingQuote?: PricingQuote | null;
  /** Shown when no quote yet (e.g. duration preview). */
  chargeTotal?: number;
  /** Final payable (after promo); matches web "Total amount". */
  payableAmount?: number;
  currency?: string;
  promoDiscount?: number;
  promoLabel?: string;
  showSubtotalWhenNoFees?: boolean;
  /** Mixed pay: wallet portion of charge total. */
  walletPortionDollars?: number;
  durationMinutes?: number;
  hourlyRate?: number | null;
  quoteLoading?: boolean;
  /** Tighter rows so a one-screen checkout step can show every line. */
  dense?: boolean;
};

export function PricingBreakdownSummary({
  sessionSubtotal,
  pricingQuote,
  chargeTotal,
  payableAmount,
  currency = "USD",
  promoDiscount,
  promoLabel,
  showSubtotalWhenNoFees = true,
  walletPortionDollars,
  durationMinutes,
  hourlyRate,
  quoteLoading = false,
  dense = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const activeCurrency = useActiveCurrency(currency);
  const fmt = useCurrencyFormatter();
  const needsFeeQuote =
    sessionSubtotal > 0 && (payableAmount ?? chargeTotal ?? sessionSubtotal) > 0;
  const awaitingQuote = quoteLoading && needsFeeQuote;
  const fees = awaitingQuote ? [] : feeRowsFromQuote(pricingQuote);
  const resolvedPromoDiscount = awaitingQuote
    ? promoDiscount
    : promoDiscount ?? promoDiscountFromQuote(pricingQuote);
  const total = awaitingQuote
    ? null
    : resolveBreakdownTotal({
        pricingQuote,
        chargeTotal,
        payableAmount,
        sessionSubtotal,
      });
  const hasFees = fees.length > 0;
  const hasPromo = (resolvedPromoDiscount ?? 0) > 0;
  const walletPortion = awaitingQuote
    ? undefined
    : walletPortionDollars ??
      (pricingQuote?.walletPortionCents != null
        ? pricingQuote.walletPortionCents / 100
        : undefined);
  const cardPortion =
    awaitingQuote || walletPortion == null
      ? undefined
      : pricingQuote?.cardPortionCents != null
        ? pricingQuote.cardPortionCents / 100
        : total != null && total > 0
          ? Math.max(0, total - walletPortion)
          : undefined;

  const showChargeInfo = (infoKey: string) => {
    const i18nKey = pricingChargeInfoI18nKey(infoKey);
    if (!i18nKey) return;
    Alert.alert(t(`${i18nKey}.title`), t(`${i18nKey}.body`));
  };

  const hourlyFromTicket =
    hourlyRate == null &&
    durationMinutes &&
    durationMinutes > 0 &&
    sessionSubtotal > 0
      ? (sessionSubtotal * 60) / durationMinutes
      : hourlyRate;

  if (sessionSubtotal <= 0 && !hasPromo && (total ?? 0) <= 0 && !quoteLoading) return null;

  return (
    <View style={[styles.box, dense && styles.boxDense]} accessibilityLiveRegion="polite">
      {durationMinutes != null && durationMinutes > 0 ? (
        <Line
          label={t("pricing.breakdown.lessonDuration")}
          value={
            hourlyFromTicket != null && hourlyFromTicket > 0
              ? t("pricing.breakdown.lessonDurationValue", {
                  minutes: durationMinutes,
                  hourly: fmt(hourlyFromTicket, { currency: activeCurrency, maximumFractionDigits: 0 }),
                })
              : `${durationMinutes} min`
          }
        />
      ) : hourlyRate != null && hourlyRate > 0 ? (
        <Line
          label={t("pricing.breakdown.hourlyRate")}
          value={t("pricing.breakdown.hourlyRateValue", {
            rate: fmt(hourlyRate, { currency: activeCurrency, maximumFractionDigits: 0 }),
          })}
        />
      ) : null}

      <View style={styles.divider} />

      {showSubtotalWhenNoFees || hasFees || hasPromo || quoteLoading ? (
        <Line
          label={t("pricing.breakdown.session")}
          value={
            sessionSubtotal > 0
              ? fmt(sessionSubtotal, { currency: activeCurrency })
              : t("pricing.breakdown.free")
          }
          infoKey="sessionSubtotal"
          onInfo={showChargeInfo}
        />
      ) : null}

      {awaitingQuote ? (
        <View style={styles.feeLoadingRow} accessibilityRole="progressbar">
          <ActivityIndicator size="small" color={c.brandNavy} />
          <Text style={styles.feeLoadingText}>{t("pricing.breakdown.calculatingFees")}</Text>
        </View>
      ) : hasFees ? (
        fees.map((row) => {
          const amount = row.amountMinor / 100;
          const formatted = fmt(Math.abs(amount), { currency: activeCurrency });
          const value = amount < 0 ? `-${formatted}` : formatted;
          return (
          <Line
            key={row.key}
            label={row.label}
            value={value}
            infoKey={row.key}
            onInfo={showChargeInfo}
            valueAccent={row.key === "surge_fee" || amount < 0}
            valueWarning={row.key === "surge_fee"}
          />
          );
        })
      ) : sessionSubtotal > 0 ? (
        <Line
          label={t("pricing.breakdown.platformFee")}
          value={t("pricing.breakdown.platformFeeFree")}
          valueAccent
          infoKey="trainee_platform_fee"
          onInfo={showChargeInfo}
        />
      ) : null}

      {hasPromo ? (
        <Line
          label={t("pricing.breakdown.discount")}
          value={`-${fmt(resolvedPromoDiscount!, { currency: activeCurrency })}${promoLabel ? ` (${promoLabel})` : ""}`}
          valueAccent
          infoKey="discount"
          onInfo={showChargeInfo}
        />
      ) : null}

      {walletPortion != null && walletPortion > 0 && cardPortion != null && cardPortion > 0 ? (
        <>
          <Line
            label={t("pricing.breakdown.walletPortion")}
            value={fmt(walletPortion, { currency: activeCurrency })}
            infoKey="wallet_portion"
            onInfo={showChargeInfo}
          />
          <Line
            label={t("pricing.breakdown.cardPortion")}
            value={fmt(cardPortion, { currency: activeCurrency })}
            infoKey="card_portion"
            onInfo={showChargeInfo}
          />
        </>
      ) : null}

      <View style={styles.divider} />

      <Line
        label={t("pricing.breakdown.totalAmount")}
        value={
          awaitingQuote
            ? t("pricing.breakdown.calculating")
            : total != null && total > 0
              ? fmt(total, { currency: activeCurrency })
              : t("pricing.breakdown.free")
        }
        bold
        total
        muted={awaitingQuote}
        infoKey={awaitingQuote ? undefined : "totalCharged"}
        onInfo={showChargeInfo}
      />
      {hasFees && !awaitingQuote && !dense ? (
        <Text style={styles.hint}>{t("pricing.breakdown.feesHint")}</Text>
      ) : null}
    </View>
  );
}

function Line({
  label,
  value,
  bold,
  valueAccent,
  valueWarning,
  muted,
  total,
  infoKey,
  onInfo,
}: {
  label: string;
  value: string;
  bold?: boolean;
  valueAccent?: boolean;
  valueWarning?: boolean;
  muted?: boolean;
  total?: boolean;
  infoKey?: string;
  onInfo?: (key: string) => void;
}) {
  const c = useThemeColors();
  const styles = useStyles();
  const showInfo = infoKey && onInfo && pricingChargeInfoI18nKey(infoKey);

  return (
    <View style={styles.line}>
      <View style={styles.labelRow}>
        <Text style={[styles.key, bold && styles.bold, muted && styles.mutedKey]}>{label}</Text>
        {showInfo ? (
          <Pressable
            onPress={() => onInfo!(infoKey!)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Learn more about ${label}`}
            style={styles.infoBtn}
          >
            <Icon name="information-circle-outline" size={16} color={c.brandNavy} />
          </Pressable>
        ) : null}
      </View>
      <Text
        style={[
          styles.value,
          bold && styles.bold,
          total && styles.totalValue,
          valueAccent && styles.accent,
          valueWarning && styles.warning,
          muted && styles.mutedValue,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function useStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      box: {
        backgroundColor: palette.surfaceMuted,
        borderRadius: radii.md,
        padding: space.md,
        gap: 8,
      },
      boxDense: {
        padding: space.sm,
        gap: 4,
      },
      divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: palette.border,
        marginVertical: 2,
      },
      line: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
      labelRow: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
      },
      key: { flex: 1, fontSize: 14, color: palette.textMuted, fontWeight: "600" },
      mutedKey: { color: palette.textMuted },
      infoBtn: { padding: 2 },
      value: { fontSize: 14, color: palette.text, fontWeight: "600", maxWidth: "46%", textAlign: "right" },
      bold: { fontWeight: "700", color: palette.text },
      totalValue: { fontSize: 15, fontWeight: "800", color: palette.brandNavy },
      accent: { color: palette.success, fontWeight: "700" },
      warning: { color: palette.warning ?? "#b45309", fontWeight: "700" },
      mutedValue: { color: palette.textMuted, fontWeight: "500" },
      feeLoadingRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 2,
      },
      feeLoadingText: {
        fontSize: 13,
        color: palette.textMuted,
        fontWeight: "600",
      },
      hint: {
        fontSize: 12,
        color: palette.textMuted,
        marginTop: 4,
      },
    })
  );
}
