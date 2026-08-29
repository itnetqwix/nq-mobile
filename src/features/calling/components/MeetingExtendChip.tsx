import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { meetingTheme } from "../meetingTheme";
import type { ExtensionPhase } from "../sessionExtensionFlowLogic";

type Props = {
  phase: ExtensionPhase;
  onPress: () => void;
  onResetFlow?: () => void;
};

/** Trainee extend CTA — matches RecordingBar / timer chip height. */
export function MeetingExtendChip({ phase, onPress, onResetFlow }: Props) {
  const handlePress = () => {
    if (
      phase === "awaiting_trainer" ||
      phase === "awaiting_payment" ||
      phase === "paying" ||
      phase === "requesting"
    ) {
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

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel="Extend session — request more time from your Expert"
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
    >
      <Ionicons name="help-circle-outline" size={15} color={meetingTheme.text} />
      <Text style={styles.label}>Extend</Text>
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
  pressed: {
    opacity: 0.88,
  },
  label: {
    color: meetingTheme.text,
    fontSize: 12,
    fontWeight: "700",
  },
});
