import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";

type Props = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  tone?: "info" | "accent" | "danger";
};

/** Small stage chip for coach-controlled modes (clips, drawing). */
export function MeetingCoachChip({ icon, label, tone = "info" }: Props) {
  const bg =
    tone === "danger"
      ? meetingTheme.chipDangerBg
      : tone === "accent"
        ? meetingTheme.chipNavyBg
        : meetingTheme.chipDefaultBg;
  return (
    <View style={[styles.chip, { backgroundColor: bg }]} pointerEvents="none">
      <Ionicons name={icon} size={14} color={meetingTheme.white} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: meetingTheme.chipBorderLight,
  },
  text: {
    color: meetingTheme.white,
    fontSize: 12,
    fontWeight: "700",
  },
});
