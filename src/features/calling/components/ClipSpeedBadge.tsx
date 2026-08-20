/**
 * Per-clip speed chip — trainer cycles; trainee read-only (web MeetingClipSpeedBadge parity).
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatClipPlaybackRate } from "../clipPlaybackRate";

type Props = {
  rate: number;
  interactive: boolean;
  onCycle?: () => void;
};

export function ClipSpeedBadge({ rate, interactive, onCycle }: Props) {
  const label = formatClipPlaybackRate(rate);
  if (interactive) {
    return (
      <Pressable
        style={styles.badge}
        onPress={(e) => {
          e.stopPropagation?.();
          onCycle?.();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Playback speed ${label}. Tap to change.`}
      >
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={[styles.badge, styles.readonly]} pointerEvents="none">
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    top: 8,
    left: 8,
    zIndex: 12,
    minWidth: 36,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(15,23,42,0.82)",
  },
  readonly: {
    opacity: 0.95,
  },
  text: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.2,
    textAlign: "center",
  },
});
