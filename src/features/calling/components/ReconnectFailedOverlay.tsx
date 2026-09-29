import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";

type Props = {
  onRejoin: () => void;
  onLeave: () => void;
};

/**
 * Blocks live call controls after socket `reconnect_failed` (10 attempts).
 * User can rejoin without being trapped in a zombie meeting UI.
 * Rendered in a Modal: Android RTCView SurfaceViews draw above same-window views.
 */
export function ReconnectFailedOverlay({ onRejoin, onLeave }: Props) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onLeave} statusBarTranslucent>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            Connection lost
          </Text>
          <Text style={styles.body}>
            We could not restore your lesson connection. Check Wi‑Fi or switch to
            cellular, then tap Rejoin. You can also leave and open the lesson again
            from your dashboard.
          </Text>
          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.btn, styles.btnPrimary, pressed && styles.pressed]}
              onPress={onRejoin}
              accessibilityRole="button"
            >
              <Text style={styles.btnPrimaryText}>Rejoin lesson</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.btn, styles.btnSecondary, pressed && styles.pressed]}
              onPress={onLeave}
              accessibilityRole="button"
            >
              <Text style={styles.btnSecondaryText}>Leave call</Text>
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
  actions: { marginTop: 8, gap: 10 },
  btn: { minHeight: 48, borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: meetingTheme.modalPrimary },
  btnPrimaryText: { color: meetingTheme.white, fontSize: 16, fontWeight: "700" },
  btnSecondary: {
    backgroundColor: meetingTheme.modalButtonSecondary,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
  },
  btnSecondaryText: { color: meetingTheme.modalText, fontSize: 16, fontWeight: "600" },
  pressed: { opacity: 0.8 },
});
