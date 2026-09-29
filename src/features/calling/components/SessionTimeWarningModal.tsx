/**
 * SessionTimeWarningModal
 * ─────────────────────────────────────────────────────────────────────────────
 * Shown when the lesson timer crosses the 5-min and 2-min thresholds. The
 * 5-min variant is informational; the 2-min variant exposes an "Extend
 * session" CTA that opens the trainee `SessionExtensionModal`.
 *
 * Auto-dismisses after `autoDismissMs` (default 5s) so the trainer/trainee can
 * keep coaching without an extra tap. Trainee-only mounted in NativeMeetingScreen.
 */

import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../../components/ui";
import { LightThemeScope, radii, space, typography } from "../../../theme";
import { meetingTheme } from "../meetingTheme";
import { Icon, type IconName } from "@/components/ui";

export type SessionWarningKind = "five" | "two";

type Props = {
  visible: boolean;
  kind: SessionWarningKind;
  /** Trainer vs trainee copy for the 2-minute warning. */
  audience?: "trainer" | "trainee";
  /** Hide the modal after this many ms (defaults to 5s). 0 disables. */
  autoDismissMs?: number;
  /** Only the trainee sees the "Extend" CTA — pass true to render it. */
  canExtend: boolean;
  onExtend: () => void;
  /** Quick +10 min auto-charge from wallet path. Set when the trainee has enough wallet balance. */
  onQuickExtendTenMin?: () => void;
  quickExtendPrice?: number;
  quickExtendCurrency?: string;
  onDismiss: () => void;
};

const COPY: Record<
  SessionWarningKind,
  { title: string; body: string; icon: IconName; color: string }
> = {
  five: {
    title: "5 minutes left",
    body: "You have 5 minutes before this lesson ends. You can request more time now.",
    icon: "time-outline",
    color: meetingTheme.infoBlue,
  },
  two: {
    title: "2 minutes left",
    body: "Want a few more minutes? Ask your Expert to extend the session.",
    icon: "alarm-outline",
    color: meetingTheme.warning,
  },
};

const TRAINER_COPY: Partial<typeof COPY> = {
  two: {
    title: "2 minutes left",
    body: "Your Enthusiast may request an extension. Lesson time keeps running until you accept; then it pauses for 60 seconds while they pay.",
    icon: "alarm-outline",
    color: meetingTheme.warning,
  },
};

export function SessionTimeWarningModal({
  visible,
  kind,
  audience = "trainee",
  autoDismissMs = 5000,
  canExtend,
  onExtend,
  onQuickExtendTenMin,
  quickExtendPrice,
  quickExtendCurrency,
  onDismiss,
}: Props) {
  const insets = useSafeAreaInsets();
  const copy =
    audience === "trainer" && TRAINER_COPY[kind]
      ? TRAINER_COPY[kind]!
      : COPY[kind];

  useEffect(() => {
    if (!visible || !autoDismissMs) return;
    const id = setTimeout(() => onDismiss(), autoDismissMs);
    return () => clearTimeout(id);
  }, [visible, autoDismissMs, onDismiss]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={[styles.backdrop, { paddingBottom: insets.bottom + space.md }]}>
        <LightThemeScope>
        <View style={styles.card}>
          <Pressable
            onPress={onDismiss}
            style={styles.closeBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Icon name="close" size={22} color={meetingTheme.modalTextMuted} />
          </Pressable>
          <View style={[styles.iconBubble, { backgroundColor: copy.color + "22" }]}>
            <Icon name={copy.icon} size={28} color={copy.color} />
          </View>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.body}>{copy.body}</Text>

          {canExtend && (kind === "two" || kind === "five") ? (
            <View style={styles.actionStack}>
              {kind === "two" && onQuickExtendTenMin ? (
                <Button
                  label={
                    quickExtendPrice
                      ? `+10 min · ${quickExtendCurrency ?? "$"}${quickExtendPrice.toFixed(0)} wallet`
                      : "+10 min · charge wallet"
                  }
                  leftIcon="flash"
                  onPress={onQuickExtendTenMin}
                  fullWidth
                />
              ) : null}
              <View style={styles.actionRow}>
                <Button
                  label={kind === "five" ? "Request extension" : "Custom"}
                  onPress={onExtend}
                  variant="secondary"
                  fullWidth
                />
                <Button label="Not now" onPress={onDismiss} variant="ghost" fullWidth />
              </View>
            </View>
          ) : (
            <Pressable onPress={onDismiss} style={styles.dismissBtn}>
              <Text style={styles.dismissText}>Got it</Text>
            </Pressable>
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
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: meetingTheme.modalBackdrop,
    paddingHorizontal: space.md,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: radii.xl,
    padding: space.lg,
    alignItems: "center",
    gap: space.sm,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  closeBtn: {
    position: "absolute",
    top: space.sm,
    right: space.sm,
    zIndex: 2,
    padding: 4,
  },
  iconBubble: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xs,
  },
  title: { ...typography.titleSm, color: meetingTheme.modalText, textAlign: "center" },
  body: { ...typography.bodySm, color: meetingTheme.modalTextSecondary, textAlign: "center", lineHeight: 20 },
  actionRow: {
    flexDirection: "row",
    gap: space.sm,
    marginTop: space.sm,
    width: "100%",
  },
  actionStack: { width: "100%", gap: space.sm, marginTop: space.sm },
  dismissBtn: {
    marginTop: space.sm,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
  },
  dismissText: { ...typography.label, color: meetingTheme.modalText },
});
