import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useReduceMotion } from "../../../lib/a11y";
import { space, typography, useThemeColors } from "../../../theme";
import type { VoiceTick } from "../hooks/useVoiceNoteRecorder";
import { formatVoiceDuration } from "../lib/voiceWaveform";
import type { VoiceMode } from "./VoiceMicButton";

const LIVE_BARS = 30;
const MIN_BAR = 3;
const MAX_BAR = 24;
const COUNTDOWN_MS = 15_000;

type Props = {
  mode: Exclude<VoiceMode, "idle">;
  subscribeTick: (fn: (tick: VoiceTick) => void) => () => void;
  maxDurationMs: number;
  finalizing: boolean;
  /** 0..1 slide-to-cancel progress while holding. */
  cancelProgress: Animated.Value;
  onCancel: () => void;
  onSend: () => void;
};

/**
 * Covers the composer's input row while a voice note is being recorded. While holding it
 * leaves the mic button (which owns the gesture) uncovered on the right; once locked it
 * shows trash / waveform / send.
 */
export function VoiceRecordingOverlay({
  mode,
  subscribeTick,
  maxDurationMs,
  finalizing,
  cancelProgress,
  onCancel,
  onSend,
}: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const reduceMotion = useReduceMotion();
  const [durationMs, setDurationMs] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => new Array(LIVE_BARS).fill(0));
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(
    () =>
      subscribeTick(({ durationMs: d, level }) => {
        setDurationMs(d);
        setLevels((prev) => [...prev.slice(1), level]);
      }),
    [subscribeTick]
  );

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.25, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  const remaining = maxDurationMs - durationMs;
  const counting = remaining <= COUNTDOWN_MS;
  const time = formatVoiceDuration(counting ? Math.max(0, remaining) : durationMs);
  const hintOpacity = cancelProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] });
  const hintShift = cancelProgress.interpolate({ inputRange: [0, 1], outputRange: [0, -40] });
  const holding = mode === "holding";

  return (
    <View
      style={[
        styles.overlay,
        { backgroundColor: c.surfaceElevated, right: holding ? 52 : 0 },
      ]}
      pointerEvents={holding ? "none" : "auto"}
    >
      {!holding ? (
        <Pressable
          onPress={onCancel}
          disabled={finalizing}
          hitSlop={8}
          style={[styles.round, { backgroundColor: c.dangerSubtle }]}
          accessibilityRole="button"
          accessibilityLabel={t("chats.room.voice.discard", { defaultValue: "Discard recording" })}
        >
          <Icon name="trash-outline" size={20} color={c.danger} />
        </Pressable>
      ) : null}

      <View
        style={styles.timerBlock}
        accessible
        accessibilityLabel={t("chats.room.voice.recordingA11y", {
          defaultValue: "Recording, {{time}}",
          time: formatVoiceDuration(durationMs),
        })}
      >
        <Animated.View style={[styles.dot, { backgroundColor: c.danger, opacity: reduceMotion ? 1 : pulse }]} />
        <Text
          style={[typography.label, styles.timer, { color: counting ? c.danger : c.text }]}
          maxFontSizeMultiplier={1.3}
        >
          {time}
        </Text>
      </View>

      {holding ? (
        <Animated.View
          style={[styles.slideHint, { opacity: hintOpacity, transform: [{ translateX: hintShift }] }]}
        >
          <Icon name="chevron-back" size={16} color={c.textMuted} />
          <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
            {t("chats.room.voice.slideToCancel", { defaultValue: "Slide to cancel" })}
          </Text>
        </Animated.View>
      ) : (
        <View style={styles.wave}>
          {levels.map((lv, i) => (
            <View
              key={i}
              style={[
                styles.bar,
                { height: MIN_BAR + lv * (MAX_BAR - MIN_BAR), backgroundColor: c.brandAccent },
              ]}
            />
          ))}
        </View>
      )}

      {!holding ? (
        <Pressable
          onPress={onSend}
          disabled={finalizing}
          hitSlop={8}
          style={[styles.round, { backgroundColor: c.brandNavy }]}
          accessibilityRole="button"
          accessibilityLabel={t("chats.room.voice.send", { defaultValue: "Send voice message" })}
        >
          {finalizing ? (
            <ActivityIndicator size="small" color={c.brandTextOn} />
          ) : (
            <Icon name="send" size={18} color={c.brandTextOn} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: 12,
    zIndex: 4,
  },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  timerBlock: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  timer: { minWidth: 38, fontVariant: ["tabular-nums"] },
  slideHint: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
  wave: {
    flex: 1,
    height: MAX_BAR,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 2,
    overflow: "hidden",
  },
  bar: { width: 3, borderRadius: 2 },
});
