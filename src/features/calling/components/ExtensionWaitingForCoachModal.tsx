import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";

type Props = {
  visible: boolean;
  onDismiss: () => void;
  onCancelRequest?: () => void;
};

/** Trainee extension blocked until coach reconnects. */
export function ExtensionWaitingForCoachModal({
  visible,
  onDismiss,
  onCancelRequest,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Waiting for coach</Text>
          <Text style={styles.body}>
            Your extension request is waiting until your Expert reconnects. Lesson
            time keeps running until they accept.
          </Text>
          <View style={styles.actions}>
            {onCancelRequest ? (
              <Pressable style={[styles.btn, styles.btnSecondary]} onPress={onCancelRequest}>
                <Text style={styles.btnSecondaryText}>Cancel request</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.btn, styles.btnPrimary]} onPress={onDismiss}>
              <Text style={styles.btnPrimaryText}>OK</Text>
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
    backgroundColor: meetingTheme.modalBackdrop,
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  title: { color: meetingTheme.modalText, fontSize: 20, fontWeight: "700" },
  body: { color: meetingTheme.modalTextSecondary, fontSize: 16, lineHeight: 22 },
  actions: { marginTop: 8, gap: 10 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnSecondary: { backgroundColor: meetingTheme.modalButtonSecondary },
  btnPrimary: { backgroundColor: meetingTheme.modalPrimary },
  btnSecondaryText: { color: meetingTheme.modalText, fontSize: 16, fontWeight: "600" },
  btnPrimaryText: { color: meetingTheme.white, fontSize: 16, fontWeight: "700" },
});
