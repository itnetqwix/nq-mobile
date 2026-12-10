import React from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { Button } from "../../../components/ui";
import { space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import { meetingTheme } from "../meetingTheme";

type Props = {
  visible: boolean;
  peerCapture: boolean;
  onDismiss: () => void;
};

/**
 * "Screen recording isn't allowed" notice.
 *
 * Rendered inside the lesson screen (not via `Alert.alert`) on purpose: a
 * native alert outlives the screen that raised it, so when the lesson closed
 * or bounced to Home the alert was left hanging over Home. A React Modal is
 * unmounted together with the lesson screen, so it can never leak.
 */
export function ScreenCaptureNoticeModal({ visible, peerCapture, onDismiss }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: c.surfaceElevated }]}>
          <Text style={[styles.title, { color: c.text }]}>Screen recording isn’t allowed</Text>
          <Text style={[styles.body, { color: c.textMuted }]}>
            {peerCapture
              ? "Your partner’s device reported screen recording. Their lesson view is hidden until they stop."
              : "Screen recording isn’t allowed on NetQwix lessons. The lesson stays hidden until screen recording stops. In-app game-plan screenshots and Plus+ Record still work."}
          </Text>
          <Button label="OK" onPress={onDismiss} fullWidth />
        </View>
      </View>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      backdrop: {
        flex: 1,
        backgroundColor: meetingTheme.modalBackdrop,
        justifyContent: "center",
        padding: space.lg,
      },
      card: { borderRadius: 16, padding: space.lg, gap: space.md },
      title: { ...typography.titleMd, fontWeight: "800" },
      body: { ...typography.bodyMd, lineHeight: 22 },
    })
  );
}
