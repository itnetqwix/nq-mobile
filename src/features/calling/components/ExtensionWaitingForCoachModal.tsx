import React, { useRef } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { LightThemeScope, radii, space, typography } from "../../../theme";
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
  // A double tap would send two cancel calls.
  const cancelledRef = useRef(false);
  if (!visible) cancelledRef.current = false;
  const handleCancel = () => {
    if (cancelledRef.current) return;
    cancelledRef.current = true;
    onCancelRequest?.();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <LightThemeScope>
          <View style={styles.card} accessibilityViewIsModal>
            <Text style={styles.title} accessibilityRole="header">
              Waiting for coach
            </Text>
            <Text style={styles.body} accessibilityLiveRegion="polite">
              Your extension request is waiting until your Expert reconnects. Lesson
              time keeps running until they accept.
            </Text>
            <View style={styles.actions}>
              {onCancelRequest ? (
                <Pressable
                  style={[styles.btn, styles.btnSecondary]}
                  onPress={handleCancel}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel request"
                >
                  <Text style={styles.btnSecondaryText}>Cancel request</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                onPress={onDismiss}
                accessibilityRole="button"
                accessibilityLabel="OK"
              >
                <Text style={styles.btnPrimaryText}>OK</Text>
              </Pressable>
            </View>
          </View>
        </LightThemeScope>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: meetingTheme.modalBackdrop,
    justifyContent: "center",
    padding: space.lg,
  },
  card: {
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: radii.xl,
    padding: space.lg,
    gap: space.md,
  },
  title: { ...typography.titleMd, color: meetingTheme.modalText },
  body: { ...typography.body, color: meetingTheme.modalTextSecondary },
  actions: { marginTop: space.sm, gap: space.sm },
  // 48pt: above the 44pt touch-target minimum.
  btn: { borderRadius: radii.md, minHeight: 48, alignItems: "center", justifyContent: "center" },
  btnSecondary: { backgroundColor: meetingTheme.modalButtonSecondary },
  btnPrimary: { backgroundColor: meetingTheme.modalPrimary },
  btnSecondaryText: { ...typography.bodyLgStrong, color: meetingTheme.modalText },
  btnPrimaryText: { ...typography.bodyLgStrong, color: meetingTheme.white },
});
