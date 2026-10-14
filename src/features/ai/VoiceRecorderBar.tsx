import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useReduceMotion } from "../../lib/a11y";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import type { VoiceTick } from "./useVoiceRecorder";
import { formatVoiceDuration } from "./voiceWaveform";

const LIVE_BARS = 28;
const MIN_BAR = 4;
const MAX_BAR = 26;
/** Show a countdown for the last stretch of the recording. */
const COUNTDOWN_MS = 10_000;

type Props = {
  subscribeTick: (fn: (tick: VoiceTick) => void) => () => void;
  maxDurationMs: number;
  /** True while the recording is being closed out; buttons are disabled. */
  finalizing: boolean;
  onCancel: () => void;
  onSend: () => void;
};

/** WhatsApp-style recording row: discard, live timer + waveform, send. Replaces the text input while recording. */
export function VoiceRecorderBar({ subscribeTick, maxDurationMs, finalizing, onCancel, onSend }: Props) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useBarStyles();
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
  const shown = counting ? Math.max(0, remaining) : durationMs;
  const time = formatVoiceDuration(shown);

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onCancel}
        disabled={finalizing}
        hitSlop={8}
        style={[styles.roundButton, { backgroundColor: colors.dangerSubtle }]}
        accessibilityRole="button"
        accessibilityLabel={t("ai.voice.discard")}
      >
        <Icon name="trash-outline" size={18} color={colors.danger} />
      </Pressable>

      <View
        style={styles.pill}
        accessible
        accessibilityLabel={t("ai.voice.recordingA11y", { time: formatVoiceDuration(durationMs) })}
      >
        <Animated.View style={[styles.dot, { backgroundColor: colors.danger, opacity: reduceMotion ? 1 : pulse }]} />
        <Text
          style={[typography.label, styles.timer, counting && { color: colors.danger }]}
          maxFontSizeMultiplier={1.3}
        >
          {time}
        </Text>
        <View style={styles.wave}>
          {levels.map((lv, i) => (
            <View
              key={i}
              style={[
                styles.bar,
                { height: MIN_BAR + lv * (MAX_BAR - MIN_BAR), backgroundColor: colors.brandAccent },
              ]}
            />
          ))}
        </View>
      </View>

      <Pressable
        onPress={onSend}
        disabled={finalizing}
        hitSlop={8}
        style={[styles.roundButton, { backgroundColor: colors.brand }]}
        accessibilityRole="button"
        accessibilityLabel={t("ai.voice.send")}
      >
        {finalizing ? (
          <ActivityIndicator size="small" color={colors.brandTextOn} />
        ) : (
          <Icon name="send" size={18} color={colors.brandTextOn} />
        )}
      </Pressable>
    </View>
  );
}

function useBarStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      },
      roundButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
      },
      pill: {
        flex: 1,
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        paddingHorizontal: 14,
        borderRadius: radii.xl,
        borderWidth: 1,
        backgroundColor: palette.input,
        borderColor: palette.inputBorder,
      },
      dot: { width: 10, height: 10, borderRadius: 5 },
      timer: { color: palette.text, minWidth: 34, fontVariant: ["tabular-nums"] },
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
    })
  );
}
