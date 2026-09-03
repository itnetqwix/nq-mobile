import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { meetingTheme } from "../meetingTheme";
import type { ExtensionPhase } from "../sessionExtensionFlowLogic";

type Props = {
  phase: ExtensionPhase;
  requestedMinutes?: number | null;
  onPress: () => void;
  onResetFlow?: () => void;
};

function chipLabel(phase: ExtensionPhase, requestedMinutes?: number | null): string {
  switch (phase) {
    case "requesting":
      return "Sending…";
    case "awaiting_trainer":
      return requestedMinutes ? `+${requestedMinutes}m requested` : "Extension requested";
    case "awaiting_payment":
    case "paying":
      return "Pay to extend";
    default:
      return "Extend";
  }
}

/** Trainee extend CTA — matches RecordingBar / timer chip height. Web-parity labels. */
export function MeetingExtendChip({ phase, requestedMinutes = null, onPress, onResetFlow }: Props) {
  const inProgress =
    phase === "awaiting_trainer" ||
    phase === "awaiting_payment" ||
    phase === "paying" ||
    phase === "requesting";

  const handlePress = () => {
    if (inProgress) {
      onPress();
      return;
    }
    if (
      phase === "rejected" ||
      phase === "cancelled" ||
      phase === "expired" ||
      phase === "error" ||
      phase === "applied"
    ) {
      onResetFlow?.();
    }
    onPress();
  };

  const label = chipLabel(phase, requestedMinutes);

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel="Extend session — request more time from your Expert"
      style={({ pressed }) => [
        styles.chip,
        inProgress && styles.chipPending,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={inProgress ? "time-outline" : "help-circle-outline"}
        size={15}
        color={meetingTheme.text}
      />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: meetingTheme.barBg,
    borderWidth: 1,
    borderColor: meetingTheme.barBorder,
  },
  chipPending: {
    borderColor: meetingTheme.infoBlue ?? meetingTheme.barBorder,
    opacity: 0.9,
  },
  pressed: {
    opacity: 0.88,
  },
  label: {
    color: meetingTheme.text,
    fontSize: 12,
    fontWeight: "700",
  },
});
