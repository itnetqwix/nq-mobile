/**
 * "Video is starting" loader for a stream tile: the participant's photo, blurred and
 * frosted like glass, with a spinner on top. No text — the tile itself is the message.
 */

import React from "react";
import { ActivityIndicator, Image, Platform, StyleSheet, Text, View } from "react-native";

import { meetingTheme } from "../meetingTheme";

type Props = {
  /** Resolved http(s) avatar URL, or null to fall back to the initial on navy. */
  avatarUri: string | null;
  name: string;
  /** PIP-sized tile: smaller spinner pill. */
  compact?: boolean;
};

// iOS blurs a lot more per unit than Android's Fresco — keep the two looking alike.
const BLUR_RADIUS = Platform.OS === "ios" ? 28 : 16;

export function StreamConnectingGlass({ avatarUri, name, compact = false }: Props) {
  const initial = (name?.trim()?.[0] ?? "?").toUpperCase();
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Connecting video"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
    >
      {avatarUri ? (
        <Image
          source={{ uri: avatarUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          blurRadius={BLUR_RADIUS}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.fallback]}>
          <Text style={styles.initial}>{initial}</Text>
        </View>
      )}
      {/* Darken a touch so the spinner reads on bright photos, then frost it. */}
      <View style={[StyleSheet.absoluteFill, styles.scrim]} />
      <View style={[StyleSheet.absoluteFill, styles.frost]} />
      <View style={styles.center}>
        <View style={[styles.pill, compact && styles.pillCompact]}>
          <ActivityIndicator size={compact ? "small" : "large"} color={meetingTheme.white} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    // meetingTheme.navy is a light token in the current theme; use a fixed slate so the
    // glass layers below stay legible when there is no photo to blur.
    backgroundColor: "#475569",
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    fontSize: 72,
    fontWeight: "700",
    color: "rgba(255,255,255,0.5)",
  },
  scrim: { backgroundColor: "rgba(10,14,30,0.28)" },
  frost: { backgroundColor: "rgba(255,255,255,0.14)" },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: "rgba(255,255,255,0.5)",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  pillCompact: { width: 40, height: 40, borderRadius: 20 },
});
