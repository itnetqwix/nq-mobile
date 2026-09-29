import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { meetingTheme } from "../meetingTheme";
import type { ExtensionPhase } from "../sessionExtensionFlowLogic";
import { Icon } from "@/components/ui";

type Props = {
  phase: ExtensionPhase;
  requestedMinutes?: number | null;
  pickerOpen?: boolean;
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

function chipTone(phase: ExtensionPhase): "idle" | "pending" | "payment" {
  if (phase === "awaiting_trainer" || phase === "requesting") return "pending";
  if (phase === "awaiting_payment" || phase === "paying") return "payment";
  return "idle";
}

/** Trainee extend CTA — web `MeetingExtendChip` chrome parity. */
export function MeetingExtendChip({
  phase,
  requestedMinutes = null,
  pickerOpen = false,
  onPress,
  onResetFlow,
}: Props) {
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
  const tone = chipTone(phase);
  const labelColor =
    tone === "pending" ? "#fef3c7" : tone === "payment" ? "#eff6ff" : meetingTheme.white;

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={{ expanded: pickerOpen }}
      accessibilityLabel={
        inProgress ? `${label} — extension in progress` : `${label} session`
      }
      style={({ pressed }) => [
        styles.chip,
        tone === "pending" && styles.chipPending,
        tone === "payment" && styles.chipPayment,
        pressed && styles.pressed,
      ]}
    >
      {phase === "requesting" ? (
        <ActivityIndicator size="small" color={labelColor} />
      ) : (
        <Icon
          name={inProgress ? "time-outline" : "help-circle-outline"}
          size={14}
          color={labelColor}
        />
      )}
      <Text style={[styles.label, { color: labelColor }]} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: meetingTheme.chipDefaultBg,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  chipPending: {
    borderColor: "rgba(251, 191, 36, 0.55)",
    backgroundColor: "rgba(120, 53, 15, 0.82)",
  },
  chipPayment: {
    borderColor: "rgba(96, 165, 250, 0.55)",
    backgroundColor: "rgba(30, 58, 138, 0.88)",
  },
  pressed: {
    opacity: 0.88,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
