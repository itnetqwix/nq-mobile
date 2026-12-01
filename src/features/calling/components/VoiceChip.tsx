/**
 * Top-bar chip: who is speaking, who is muted, and a distinct pulse when both talk.
 * Web parity: `MeetingVoiceChip`. State comes from LiveKit (mute + active speakers).
 */

import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/ui";
import { meetingTheme } from "../meetingTheme";
import {
  voiceLabel,
  voiceSummary,
  voiceTone,
  type VoiceTone,
} from "../voicePresence";

const SPEAK = "#4ade80";
const MUTED = "#f87171";

type Props = {
  localMuted: boolean;
  remoteMuted: boolean;
  localLevel: number;
  remoteLevel: number;
  peerLabel: string;
};

function Bars({ active, color }: { active: boolean; color: string }) {
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;
  const c = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      [a, b, c].forEach((v) => {
        v.stopAnimation();
        v.setValue(0);
      });
      return;
    }
    const loops = [a, b, c].map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: false }),
          Animated.timing(v, { toValue: 0, duration: 320, useNativeDriver: false }),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, a, b, c]);

  return (
    <View style={styles.bars} accessibilityElementsHidden>
      {[a, b, c].map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            { backgroundColor: color },
            { height: v.interpolate({ inputRange: [0, 1], outputRange: [3, 12] }) },
          ]}
        />
      ))}
    </View>
  );
}

function Voice({ who, tone }: { who: string; tone: VoiceTone }) {
  const color = tone === "speaking" ? SPEAK : tone === "muted" ? MUTED : meetingTheme.chromeIcon;
  return (
    <View style={[styles.who, tone === "idle" && styles.whoIdle]}>
      <Icon name={tone === "muted" ? "mic-off-outline" : "mic-outline"} size={13} color={color} />
      {tone === "muted" ? null : <Bars active={tone === "speaking"} color={color} />}
      <Text style={[styles.name, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {who}
      </Text>
    </View>
  );
}

export function VoiceChip({ localMuted, remoteMuted, localLevel, remoteLevel, peerLabel }: Props) {
  const local = voiceTone(localMuted, localLevel);
  const remote = voiceTone(remoteMuted, remoteLevel);
  const summary = voiceSummary(local, remote);
  const both = summary === "both";
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!both) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 450, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0, duration: 450, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [both, pulse]);

  return (
    <Animated.View
      style={[
        styles.chip,
        both && {
          borderColor: SPEAK,
          borderWidth: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 3] }),
        },
      ]}
      accessible
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      accessibilityLabel={voiceLabel(summary, local, remote, peerLabel)}
    >
      <Voice who="You" tone={local} />
      <Voice who={peerLabel} tone={remote} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
  },
  who: { flexDirection: "row", alignItems: "center", gap: 4 },
  whoIdle: { opacity: 0.7 },
  name: { fontSize: 11, fontWeight: "600", maxWidth: 64 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12 },
  bar: { width: 2, borderRadius: 1 },
});
