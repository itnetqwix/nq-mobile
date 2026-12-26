/**
 * SessionBillSummary
 * ------------------
 * Swiggy-style detailed bill breakdown shown to trainees after a session.
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { AppColors } from "../../../theme";
import { Icon } from "@/components/ui";

type Extension = {
  minutes: number;
  amount: number;
  status: string;
};

type Props = {
  sessionAmount: number;
  durationMinutes?: number | null;
  platformFee?: number | null;
  serviceFee?: number | null;
  surge?: number | null;
  processingFee?: number | null;
  tax?: number | null;
  promoDiscount?: number | null;
  promoCode?: string | null;
  referralDiscount?: number | null;
  extensions?: Extension[];
  chargeTotal?: number | null;
  currency?: string;
};

function fmt(amount: number, currency = "$") {
  return `${currency}${amount.toFixed(2)}`;
}

export function SessionBillSummary({
  sessionAmount,
  durationMinutes,
  platformFee,
  serviceFee,
  surge,
  processingFee,
  tax,
  promoDiscount,
  promoCode,
  referralDiscount,
  extensions = [],
  chargeTotal,
  currency = "$",
}: Props) {
  const { t } = useAppTranslation();
  const styles = useBillStyles();
  const c = useThemeColors();

  const sessionLabel = durationMinutes
    ? t("sessions.bill.sessionWithDuration", { minutes: durationMinutes })
    : t("sessions.bill.sessionFee");

  const appliedExtensions = extensions.filter(
    (e) => e.status === "applied" && e.amount > 0
  );
  const listedExtensions = extensions.filter(
    (e) => e.minutes > 0 || e.amount > 0
  );

  const grandTotal =
    sessionAmount +
    (surge ?? 0) +
    (platformFee ?? 0) +
    (serviceFee ?? 0) +
    (processingFee ?? 0) +
    (tax ?? 0) +
    appliedExtensions.reduce((s, e) => s + e.amount, 0);

  const totalDiscounts = (promoDiscount ?? 0) + (referralDiscount ?? 0);
  const toPay = chargeTotal != null ? chargeTotal : Math.max(0, grandTotal - totalDiscounts);
  const hasFees = !!(platformFee || serviceFee || processingFee || tax);
  const hasDiscounts = totalDiscounts > 0;

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{t("sessions.bill.title")}</Text>

      <BillRow label={sessionLabel} value={fmt(sessionAmount, currency)} styles={styles} />

      {listedExtensions.map((ext, i) => (
        <BillRow
          key={`ext-${i}`}
          label={
            ext.status && ext.status !== "applied"
              ? `${t("sessions.bill.extension", { minutes: ext.minutes })} · ${ext.status}`
              : t("sessions.bill.extension", { minutes: ext.minutes })
          }
          value={fmt(ext.amount, currency)}
          muted
          styles={styles}
        />
      ))}

      {surge ? (
        <BillRow
          label={t("sessions.bill.peakPricing")}
          value={fmt(surge, currency)}
          muted
          styles={styles}
        />
      ) : null}

      {platformFee ? (
        <BillRow
          label={t("sessions.bill.platformFee")}
          value={fmt(platformFee, currency)}
          muted
          styles={styles}
        />
      ) : null}

      {serviceFee ? (
        <BillRow
          label={t("sessions.bill.serviceFee")}
          value={fmt(serviceFee, currency)}
          muted
          styles={styles}
        />
      ) : null}

      {processingFee ? (
        <BillRow
          label={t("sessions.bill.processingFee")}
          value={fmt(processingFee, currency)}
          muted
          styles={styles}
        />
      ) : null}

      {tax ? (
        <BillRow
          label={t("sessions.bill.taxes")}
          value={fmt(tax, currency)}
          muted
          styles={styles}
        />
      ) : null}

      <View style={styles.divider} />

      <BillRow
        label={t("sessions.bill.grandTotal")}
        value={fmt(grandTotal, currency)}
        bold
        styles={styles}
      />

      {promoDiscount && promoDiscount > 0 ? (
        <BillRow
          label={
            promoCode
              ? t("sessions.bill.couponWithCode", { code: promoCode })
              : t("sessions.bill.coupon")
          }
          value={`- ${fmt(promoDiscount, currency)}`}
          accent
          styles={styles}
        />
      ) : null}

      {referralDiscount && referralDiscount > 0 ? (
        <BillRow
          label={t("sessions.bill.referralDiscount")}
          value={`- ${fmt(referralDiscount, currency)}`}
          accent
          styles={styles}
        />
      ) : null}

      <View style={styles.toPayRow}>
        <Text style={styles.toPayLabel}>{t("sessions.bill.toPay")}</Text>
        <Text style={styles.toPayValue}>{fmt(toPay, currency)}</Text>
      </View>

      {hasDiscounts ? (
        <View style={styles.savingsStrip}>
          <Icon name="pricetag" size={13} color={c.success} />
          <Text style={styles.savingsText}>
            {t("sessions.bill.saved", { amount: fmt(totalDiscounts, currency) })}
          </Text>
        </View>
      ) : null}

      {hasFees ? (
        <Text style={styles.footnote}>{t("sessions.bill.footnote")}</Text>
      ) : null}
    </View>
  );
}

type BillStyles = ReturnType<typeof useBillStyles>;

type RowProps = {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
  accent?: boolean;
  styles: BillStyles;
};

function BillRow({ label, value, bold, muted, accent, styles }: RowProps) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, muted && styles.rowLabelMuted, bold && styles.boldText]}>
        {label}
      </Text>
      <Text
        style={[
          styles.rowValue,
          muted && styles.rowValueMuted,
          accent && styles.rowValueAccent,
          bold && styles.boldText,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function useBillStyles() {
  return useThemedStyles((c: AppColors) =>
    StyleSheet.create({
      container: {
        borderRadius: radii.lg,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: "hidden",
        marginTop: space.sm,
        backgroundColor: c.surfaceElevated,
        borderColor: c.border,
      },
      heading: {
        ...typography.titleSm,
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
        color: c.text,
        letterSpacing: -0.2,
      },
      row: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: 9,
      },
      rowLabel: {
        ...typography.bodySm,
        flex: 1,
        paddingRight: 8,
        color: c.text,
      },
      rowLabelMuted: { color: c.textMuted },
      rowValue: {
        ...typography.label,
        color: c.text,
      },
      rowValueMuted: { color: c.textMuted },
      rowValueAccent: { color: c.success, fontWeight: "700" },
      boldText: {
        ...typography.button,
      },
      divider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        marginHorizontal: space.md,
        marginVertical: 4,
        borderColor: c.border,
      },
      toPayRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: 12,
        borderTopWidth: 1.5,
        marginTop: 4,
        borderTopColor: c.border,
      },
      toPayLabel: {
        ...typography.bodyMdStrong,
        color: c.text,
      },
      toPayValue: {
        ...typography.titleMd,
        letterSpacing: -0.5,
        color: c.text,
      },
      savingsStrip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: space.md,
        paddingVertical: 10,
        backgroundColor: c.brandAccentSubtle,
      },
      savingsText: {
        ...typography.labelStrong,
        color: c.success,
      },
      footnote: {
        ...typography.caption,
        paddingHorizontal: space.md,
        paddingBottom: space.md,
        paddingTop: 4,
        lineHeight: 16,
        color: c.textMuted,
      },
    })
  );
}
