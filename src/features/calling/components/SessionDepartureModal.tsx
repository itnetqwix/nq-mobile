import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { SessionDeparturePrompt } from "../useSessionDeparture";
import {
  departureEndHint,
  departureEndLabel,
  departureModalBody,
  departureModalTitle,
  departureReasonLine,
  departureStayHint,
  departureStayLabel,
} from "../lessonExitCopy";
import { meetingTheme } from "../meetingTheme";

type Props = {
  visible: boolean;
  prompt: SessionDeparturePrompt | null;
  isTrainer: boolean;
  responding: boolean;
  /** Auto-choose "Stay in lesson" after this many ms (default 5s). 0 disables. */
  autoStayMs?: number;
  /** Why the lesson cannot be ended yet; hides the End choice. */
  endBlockedHint?: string | null;
  /** Message from a failed answer, shown here because toasts sit under the modal. */
  notice?: string | null;
  onStay: () => void;
  onEndSession: () => void;
};

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
}

export function SessionDepartureModal({
  visible,
  prompt,
  isTrainer,
  responding,
  autoStayMs = 5000,
  endBlockedHint,
  notice,
  onStay,
  onEndSession,
}: Props) {
  useEffect(() => {
    if (!visible || !prompt || !autoStayMs || responding) return;
    const id = setTimeout(() => onStay(), autoStayMs);
    return () => clearTimeout(id);
  }, [visible, prompt, autoStayMs, responding, onStay]);

  if (!prompt) return null;

  const rejoinTime = formatTime(prompt.rejoinDeadlineAt);
  const bookedEndTime = formatTime(prompt.bookedEndAt);
  const who = {
    departedDisplayName: prompt.departedDisplayName,
    departedRole: prompt.departedRole,
    isTrainer,
  };
  const reasonLine = departureReasonLine(prompt.leaveReasonCode, prompt.leaveReasonText);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onStay}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{departureModalTitle(who)}</Text>
          <Text style={styles.body}>{departureModalBody(who)}</Text>
          {reasonLine ? <Text style={styles.reason}>{reasonLine}</Text> : null}
          {rejoinTime ? (
            <Text style={styles.meta}>
              They can rejoin until {rejoinTime}
              {bookedEndTime ? ` · session ends at ${bookedEndTime}` : ""}.
            </Text>
          ) : bookedEndTime ? (
            <Text style={styles.meta}>Booked session ends at {bookedEndTime}.</Text>
          ) : null}
          <Text style={styles.hint}>{departureStayHint(prompt.departedRole)}</Text>
          <Text style={styles.hint}>{endBlockedHint || departureEndHint()}</Text>
          {notice ? <Text style={styles.reason}>{notice}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              style={[styles.btn, styles.btnSecondary]}
              onPress={onStay}
              disabled={responding}
              accessibilityRole="button"
              accessibilityLabel={departureStayLabel()}
            >
              <Text style={styles.btnSecondaryText}>{departureStayLabel()}</Text>
            </Pressable>
            {endBlockedHint ? null : (
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                onPress={onEndSession}
                disabled={responding}
                accessibilityRole="button"
                accessibilityLabel={departureEndLabel()}
              >
                <Text style={styles.btnPrimaryText}>
                  {responding ? "Ending…" : departureEndLabel()}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: meetingTheme.modalBackdrop,
    justifyContent: "center",
    padding: 24,
    zIndex: 200,
    elevation: 200,
  },
  card: {
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  title: { color: meetingTheme.modalText, fontSize: 20, fontWeight: "700" },
  body: { color: meetingTheme.modalTextSecondary, fontSize: 16, lineHeight: 22 },
  reason: { color: meetingTheme.modalText, fontSize: 15, lineHeight: 21, fontWeight: "600" },
  meta: { color: meetingTheme.modalTextSecondary, fontSize: 14, lineHeight: 20 },
  hint: { color: meetingTheme.modalTextMuted, fontSize: 14, lineHeight: 20 },
  actions: { marginTop: 8, gap: 10 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnSecondary: {
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
  },
  btnPrimary: { backgroundColor: meetingTheme.danger },
  btnSecondaryText: { color: meetingTheme.modalText, fontSize: 16, fontWeight: "600" },
  btnPrimaryText: { color: meetingTheme.white, fontSize: 16, fontWeight: "700" },
});
