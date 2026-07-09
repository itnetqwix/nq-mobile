import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { SessionCountdownText } from "../../sessions/components/SessionCountdownText";

type Props = {
  deadlineMs: number;
  label: string;
  variant?: "default" | "urgent";
  onExpired?: () => void;
};

export function InstantLessonDeadlineChip({
  deadlineMs,
  label,
  variant = "default",
  onExpired,
}: Props) {
  const styles = useStyles();
  const urgent = variant === "urgent";

  return (
    <View style={[styles.wrap, urgent && styles.wrapUrgent]}>
      <Text style={[styles.label, urgent && styles.labelUrgent]}>{label}</Text>
      <SessionCountdownText
        deadlineMs={deadlineMs}
        label=""
        onExpired={onExpired}
        timeOnly
      />
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: 6,
        paddingHorizontal: space.sm,
        borderRadius: radii.md,
        backgroundColor: c.surfaceMuted,
        alignSelf: "flex-start",
      },
      wrapUrgent: {
        backgroundColor: c.warningSubtle,
      },
      label: {
        ...typography.bodySm,
        fontWeight: "600",
        color: c.textMuted,
      },
      labelUrgent: {
        color: c.warningText,
      },
    })
  );
}
