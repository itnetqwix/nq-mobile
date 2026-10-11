import React from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { meetingTheme } from "../meetingTheme";

export function MeetingConnectingGate() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={meetingTheme.text} />
      <Text style={styles.centerText}>Connecting to your session…</Text>
    </View>
  );
}

export function MeetingPermissionsDeniedGate({
  onRetry,
}: {
  onRetry: () => void;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.centerTitle}>Camera and microphone required</Text>
      <Text style={styles.centerText}>
        NetQwix needs camera and microphone access to start your lesson. Enable both in
        Settings, then return here.
      </Text>
      <Pressable style={styles.permBtn} onPress={() => void Linking.openSettings()}>
        <Text style={styles.permBtnText}>Open Settings</Text>
      </Pressable>
      <Pressable style={[styles.permBtn, styles.permBtnSecondary]} onPress={onRetry}>
        <Text style={[styles.permBtnText, styles.permBtnTextSecondary]}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function MeetingSessionUnavailableGate({ onGoHome }: { onGoHome: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.centerTitle}>Session unavailable</Text>
      <Text style={styles.centerText}>
        We can't find this lesson. It may have ended or been removed from your schedule.
      </Text>
      <Pressable style={styles.permBtn} onPress={onGoHome}>
        <Text style={styles.permBtnText}>Go to home</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.background,
    padding: 24,
    gap: 12,
  },
  centerText: { color: meetingTheme.textMuted, textAlign: "center", fontSize: 14 },
  centerTitle: {
    color: meetingTheme.text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  permBtn: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: meetingTheme.modalPrimary,
  },
  permBtnSecondary: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: meetingTheme.controlBorderStrong,
  },
  permBtnText: {
    color: meetingTheme.white,
    fontWeight: "600",
    fontSize: 15,
    minHeight: 20,
    textAlign: "center",
  },
  permBtnTextSecondary: { color: meetingTheme.textMuted },
});
