import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import type { SessionCancellation } from "../../home/api/homeApi";
import {
  describeCancellationGrace,
  describeCancellationTiers,
  type CancellationGrace,
  type CancellationTier,
} from "../../../lib/sessions/cancellationPolicy";

export function CancellationPolicyNote({
  tiers,
  grace,
  forCoach = false,
  style,
}: {
  tiers: CancellationTier[] | null | undefined;
  grace?: CancellationGrace | null;
  forCoach?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const lines = describeCancellationTiers(t, tiers);
  if (!lines.length) return null;
  const graceLine = forCoach ? null : describeCancellationGrace(t, grace);
  return (
    <View style={[styles.box, style]}>
      <Text style={styles.title}>
        {t("sessions.cancelPolicyHeading", { defaultValue: "Cancellation policy:" })}
      </Text>
      {lines.map((line) => (
        <Text key={line} style={styles.body}>
          {line}
        </Text>
      ))}
      {graceLine ? <Text style={styles.body}>{graceLine}</Text> : null}
      <Text style={styles.foot}>
        {forCoach
          ? t("sessions.cancelPolicyCoachFoot", {
              defaultValue:
                "Applies when your Enthusiast cancels — you keep your share of the non-refunded amount (after the platform fee). If you cancel, they get a full refund.",
            })
          : t("sessions.cancelPolicyTraineeFoot", {
              defaultValue:
                "Free to cancel while the Expert hasn't confirmed. Refunds go to your original payment method or wallet.",
            })}
      </Text>
    </View>
  );
}

export function SessionCancellationSummary({
  cancellation: c,
  isTrainer,
}: {
  cancellation: SessionCancellation;
  isTrainer: boolean;
}) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const byKey =
    c.cancelled_by === "trainee"
      ? isTrainer
        ? "sessions.cancelledByTraineeForCoach"
        : "sessions.cancelledBySelf"
      : c.cancelled_by === "trainer"
        ? isTrainer
          ? "sessions.cancelledBySelf"
          : "sessions.cancelledByCoach"
        : c.cancelled_by === "admin"
          ? "sessions.cancelledBySupport"
          : "sessions.cancelledAutomatically";
  const when = c.cancelled_at ? new Date(c.cancelled_at).toLocaleString() : null;
  const share = 100 - (c.refund_percent ?? 0);

  let outcome: string | null = null;
  if (isTrainer) {
    outcome = c.late_cancel
      ? c.coach_payout_amount
        ? t("sessions.lateCancelPaidAmount", {
            amount: c.coach_payout_amount.toFixed(2),
            share,
            defaultValue:
              "Late cancellation — ${{amount}} was added to your wallet ({{share}}% of your earnings).",
          })
        : t("sessions.lateCancelPaidShare", {
            share,
            defaultValue: "Late cancellation — you receive {{share}}% of your earnings for this session.",
          })
      : t("sessions.cancelNoPayout", { defaultValue: "No payout for this session." });
  } else if (c.refund_percent != null) {
    outcome =
      c.refund_percent === 0
        ? t("sessions.cancelNoRefundApplied", {
            defaultValue: "No refund — cancelled inside the cancellation window.",
          })
        : c.refunded_amount != null
          ? t("sessions.cancelRefundedAmount", {
              amount: c.refunded_amount.toFixed(2),
              percent: c.refund_percent,
              defaultValue:
                "${{amount}} refunded ({{percent}}%) to your original payment method or wallet.",
            })
          : t("sessions.cancelRefundedPercent", {
              percent: c.refund_percent,
              defaultValue: "{{percent}}% refunded to your original payment method or wallet.",
            });
  }

  return (
    <View style={[styles.box, styles.cancelBox]}>
      <Text style={styles.title}>
        {t(byKey, { defaultValue: "Cancelled" })}
        {when ? <Text style={styles.body}>{` · ${when}`}</Text> : null}
      </Text>
      {outcome ? <Text style={styles.body}>{outcome}</Text> : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      box: {
        marginHorizontal: space.lg,
        marginTop: space.sm,
        padding: space.md,
        gap: 2,
        borderRadius: radii.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surfaceMuted ?? palette.surface,
      },
      cancelBox: { backgroundColor: palette.dangerSubtle },
      title: { ...typography.label, color: palette.text },
      body: { ...typography.caption, color: palette.textMuted, lineHeight: 18 },
      foot: { ...typography.caption, color: palette.textMuted, marginTop: space.xs, opacity: 0.8 },
    })
  );
}
