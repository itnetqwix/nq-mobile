import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

type Props = {
  email?: string | null;
  sessionId?: string | null;
  showFullSessionId?: boolean;
};

export function MeetingWatermark({
  email,
  sessionId,
  showFullSessionId = false,
}: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const sessionLabel = sessionId
    ? showFullSessionId
      ? String(sessionId)
      : String(sessionId).slice(-8)
    : null;
  const label = [
    email?.trim() || "NetQwix",
    sessionLabel,
    now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden>
      <View style={styles.chip}>
        <Text style={styles.text}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    position: "absolute",
    top: "32%",
    alignSelf: "center",
    left: 24,
    right: 24,
    alignItems: "center",
    transform: [{ rotate: "-12deg" }],
  },
  text: {
    color: "rgba(255,255,255,0.38)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
