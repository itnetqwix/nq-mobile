/**
 * RecordingBar — visual indicator that the live lesson is being recorded.
 */

import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { meetingTheme } from "../meetingTheme";

type Props = {
  active: boolean;
  peerActive?: boolean;
  onStop?: () => void;
};

export function RecordingBar({ active, peerActive, onStop }: Props) {
  const pulse = useRef(new Animated.Value(1)).current;
  const width = useRef(new Animated.Value(0.72)).current;
  const startedAt = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) {
      startedAt.current = null;
      setElapsed(0);
      width.setValue(0.72);
      return;
    }
    startedAt.current = Date.now();
    const id = setInterval(() => {
      if (!startedAt.current) return;
      setElapsed(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);

    Animated.spring(width, {
      toValue: 1,
      friction: 7,
      tension: 80,
      useNativeDriver: true,
    }).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.4,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    return () => {
      clearInterval(id);
      loop.stop();
    };
  }, [active, pulse, width]);

  if (!active && !peerActive) return null;

  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {active ? (
        <Animated.View style={[styles.chip, { transform: [{ scaleX: width }] }]}>
          <Animated.View style={[styles.dot, { opacity: pulse }]} />
          <Text style={styles.label}>
            REC {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
          </Text>
          {onStop ? (
            <Pressable onPress={onStop} hitSlop={6} style={styles.stop}>
              <Ionicons name="stop" size={14} color={meetingTheme.white} />
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
      {peerActive ? (
        <View style={[styles.chip, styles.peerChip]}>
          <Text style={styles.label}>They’re recording (private)</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 76,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 25,
    gap: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: meetingTheme.overlayMedium,
  },
  peerChip: {
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  dot: { width: 10, height: 10, borderRadius: 999, backgroundColor: meetingTheme.recordingDot },
  label: { color: meetingTheme.white, fontSize: 13, fontFamily: "Menlo", fontWeight: "700" },
  stop: {
    marginLeft: 6,
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: meetingTheme.noticeBanner,
    alignItems: "center",
    justifyContent: "center",
  },
});
