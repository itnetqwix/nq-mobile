import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { SessionDeparturePrompt } from "../useSessionDeparture";
import {
  departureEndHint,
  departureEndLabel,
  departureModalBody,
  departureModalTitle,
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onStay}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{departureModalTitle()}</Text>
          <Text style={styles.body}>
            {departureModalBody({
              departedDisplayName: prompt.departedDisplayName,
              departedRole: prompt.departedRole,
              isTrainer,
            })}
          </Text>
          {rejoinTime ? (
            <Text style={styles.meta}>
              They can rejoin until {rejoinTime}
              {bookedEndTime ? ` · session ends at ${bookedEndTime}` : ""}.
            </Text>
          ) : bookedEndTime ? (
            <Text style={styles.meta}>Booked session ends at {bookedEndTime}.</Text>
          ) : null}
          <Text style={styles.hint}>{departureStayHint(prompt.departedRole)}</Text>
          <Text style={styles.hint}>{departureEndHint()}</Text>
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
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: meetingTheme.scrim,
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
    borderColor: meetingTheme.borderOnDark25,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  title: { color: meetingTheme.text, fontSize: 20, fontWeight: "700" },
  body: { color: meetingTheme.textSecondary, fontSize: 16, lineHeight: 22 },
  meta: { color: meetingTheme.textTertiary, fontSize: 14, lineHeight: 20 },
  hint: { color: meetingTheme.hint, fontSize: 14, lineHeight: 20 },
  actions: { marginTop: 8, gap: 10 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnSecondary: {
    backgroundColor: meetingTheme.buttonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.borderOnDark25,
  },
  btnPrimary: { backgroundColor: meetingTheme.danger },
  btnSecondaryText: { color: meetingTheme.text, fontSize: 16, fontWeight: "600" },
  btnPrimaryText: { color: meetingTheme.text, fontSize: 16, fontWeight: "700" },
});
