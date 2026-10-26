/**
 * TrainerExtensionRequestModal
 * ─────────────────────────────────────────────────────────────────────────────
 * Shown on the trainer side for a pending request and again after accept
 * while the trainee pays (60s paused window).
 *
 * UX
 *   - Pending: trainee name + minutes + Accept / Reject. Lesson time still runs.
 *   - Paying: session paused, countdown, no Accept/Reject.
 *
 * Tapping outside / hardware back is treated as "ignore" while pending —
 * auto-reject closes the request if they never decide (timer was never paused).
 */

import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../../components/ui";
import { LightThemeScope, radii, space, typography } from "../../../theme";
import { meetingTheme } from "../meetingTheme";
import type { UseSessionExtensionFlow } from "../useSessionExtensionFlow";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useRoleLabels } from "../../../lib/intl/useRoleLabels";
import { Icon } from "@/components/ui";

type Props = {
  flow: UseSessionExtensionFlow;
  /** Optional display name for the trainee (e.g. peer.fullname). */
  traineeName?: string | null;
};

function formatCountdown(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function useCountdownToIso(iso: string | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return 0;
  const target = new Date(iso).getTime();
  return Math.max(0, Math.floor((target - now) / 1000));
}

export function TrainerExtensionRequestModal({ flow, traineeName }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useAppTranslation();
  const { enthusiast } = useRoleLabels();
  const { state, acceptRequest, rejectRequest } = flow;
  const { phase, request } = state;

  const isPending = phase === "awaiting_trainer" && !!request;
  const isPaying =
    (phase === "awaiting_payment" || phase === "paying") && !!request;
  const isVisible = isPending || isPaying;
  const expiryCountdown = useCountdownToIso(request?.expiresAt ?? null);
  const [busy, setBusy] = useState<"accept" | "reject" | null>(null);

  useEffect(() => {
    if (!isVisible) setBusy(null);
  }, [isVisible]);

  // Always release the buttons: a failed accept/reject used to leave both disabled until the
  // request expired, with no way to retry.
  const runDecision = async (kind: "accept" | "reject") => {
    if (!request) return;
    setBusy(kind);
    try {
      // The hook surfaces its own error alert.
      if (kind === "accept") await acceptRequest(request.requestId);
      else await rejectRequest(request.requestId);
    } finally {
      setBusy(null);
    }
  };
  const handleAccept = () => runDecision("accept");
  const handleReject = () => runDecision("reject");

  return (
    <Modal
      visible={isVisible}
      transparent
      animationType="slide"
      // Android back: ignore, the trainer must accept/decline (or it auto-declines).
      onRequestClose={() => undefined}
    >
      <View style={[styles.backdrop, { paddingBottom: insets.bottom + space.md }]}>
        <LightThemeScope>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Icon name="alarm-outline" size={22} color={meetingTheme.modalPrimary} />
            <Text style={styles.title}>Extension request</Text>
          </View>
          <Text style={styles.sub}>
            {isPaying
              ? state.paymentStarted
                ? `Payment in progress for +${request?.minutes ?? 0} min — the lesson stays paused until it goes through.`
                : `You accepted. Session is paused while they pay for +${request?.minutes ?? 0} min. Time left: ${formatCountdown(expiryCountdown)}.`
              : traineeName
              ? t("meeting.departure.extensionWants", {
                  name: traineeName,
                  minutes: request?.minutes ?? 0,
                  defaultValue: `${traineeName} wants ${request?.minutes ?? 0} more minutes on this lesson.`,
                })
              : t("meeting.departure.extensionWantsRole", {
                  enthusiast,
                  minutes: request?.minutes ?? 0,
                  defaultValue: `${enthusiast} wants ${request?.minutes ?? 0} more minutes on this lesson.`,
                })}
          </Text>
          {!isPaying ? (
            <Text style={styles.sub}>
              Lesson time is still running. Accept to pause for 60 seconds while they
              pay. Earnings settle to your wallet until you connect a bank account.
            </Text>
          ) : null}

          <View style={styles.summaryRow}>
            <View style={styles.summaryCell}>
              <Text style={styles.summaryLabel}>Extra time</Text>
              <Text style={styles.summaryValue}>+{request?.minutes ?? 0} min</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={styles.summaryLabel}>You earn</Text>
              <Text style={styles.summaryValue}>
                {request?.trainerNetCents != null
                  ? `$${(request.trainerNetCents / 100).toFixed(2)}`
                  : "—"}
              </Text>
            </View>
          </View>

          <View style={styles.countdownBlock}>
            <ActivityIndicator color={meetingTheme.modalPrimary} />
            <Text style={styles.countdownText}>
              {isPaying
                ? state.paymentStarted
                  ? "Paying now…"
                  : `Payment window ${formatCountdown(expiryCountdown)}`
                : `Auto-decline in ${formatCountdown(expiryCountdown)}`}
            </Text>
          </View>

          {isPaying ? null : (
            <>
          <Button
            label={busy === "accept" ? "Approving…" : "Accept"}
            onPress={handleAccept}
            disabled={busy != null}
            fullWidth
          />
          <Button
            label={busy === "reject" ? "Declining…" : "Decline"}
            onPress={handleReject}
            disabled={busy != null}
            variant="ghost"
            fullWidth
          />
            </>
          )}
        </View>
        </LightThemeScope>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: meetingTheme.modalBackdrop,
  },
  sheet: {
    backgroundColor: meetingTheme.modalSurface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  title: { ...typography.titleSm, color: meetingTheme.modalText, flex: 1 },
  sub: { ...typography.bodySm, color: meetingTheme.modalTextSecondary, lineHeight: 20 },
  summaryRow: {
    flexDirection: "row",
    gap: space.sm,
    marginVertical: space.md,
  },
  summaryCell: {
    flex: 1,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    borderRadius: radii.md,
    alignItems: "center",
    gap: 4,
  },
  summaryLabel: { ...typography.label, color: meetingTheme.modalTextMuted },
  summaryValue: { ...typography.titleSm, color: meetingTheme.modalText },
  countdownBlock: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginBottom: space.sm,
  },
  countdownText: { ...typography.bodySm, color: meetingTheme.modalTextMuted },
});
