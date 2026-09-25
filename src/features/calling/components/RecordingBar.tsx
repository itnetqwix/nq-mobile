/**
 * Recording control cluster — web `MeetingRecordControl` chrome parity.
 */

import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";
import type { RecordingUiState } from "../useInstantLessonRecording";
import type { RecordingQualityTiers } from "../recordingQuality";
import { Icon } from "@/components/ui";

type Props = {
  visible: boolean;
  uiState: RecordingUiState;
  elapsedSeconds: number;
  uploading?: boolean;
  disabled?: boolean;
  peerRecording?: boolean;
  /** Capture quality ladder ≤ plan max. Hidden when < 2 options. */
  qualityOptions?: RecordingQualityTiers[];
  selectedQuality?: RecordingQualityTiers | null;
  onSelectQuality?: (tier: RecordingQualityTiers) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  /** Hide pause/resume for ReplayKit native_screen (no clean pause). */
  canPause?: boolean;
};

function formatElapsed(total: number) {
  const mins = Math.floor(Math.max(0, total) / 60);
  const secs = Math.max(0, total) % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function tierLabel(tier: RecordingQualityTiers): string {
  return tier === "2k" ? "2K" : tier;
}

export function RecordingBar({
  visible,
  uiState,
  elapsedSeconds,
  uploading = false,
  disabled = false,
  peerRecording = false,
  qualityOptions = [],
  selectedQuality = null,
  onSelectQuality,
  onStart,
  onPause,
  onResume,
  onStop,
  canPause = true,
}: Props) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (uiState !== "recording") {
      pulse.setValue(1);
      return;
    }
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
    return () => loop.stop();
  }, [pulse, uiState]);

  if (!visible && !peerRecording) return null;

  const time = formatElapsed(elapsedSeconds);
  const showQualityPicker =
    visible &&
    uiState === "idle" &&
    qualityOptions.length > 1 &&
    !!onSelectQuality;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {peerRecording && uiState === "idle" ? (
        <View style={[styles.chromeChip, styles.peerChip]} accessibilityRole="text">
          <Text style={styles.peerLabel} maxFontSizeMultiplier={1.2}>
            They’re recording
          </Text>
        </View>
      ) : null}

      {showQualityPicker ? (
        <View style={styles.qualityRow} accessibilityRole="radiogroup">
          {qualityOptions.map((tier) => {
            const active = selectedQuality === tier;
            return (
              <Pressable
                key={tier}
                onPress={() => onSelectQuality?.(tier)}
                style={[styles.qualityChip, active && styles.qualityChipActive]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Record at ${tierLabel(tier)}`}
              >
                <Text
                  style={[styles.qualityText, active && styles.qualityTextActive]}
                  maxFontSizeMultiplier={1.2}
                >
                  {tierLabel(tier)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {visible && uiState === "idle" ? (
        <Pressable
          onPress={onStart}
          disabled={disabled || uploading}
          style={[styles.startBtn, (disabled || uploading) && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="Record lesson"
        >
          <Icon name="radio-button-on" size={12} color={meetingTheme.white} />
          <Text style={styles.startLabel} maxFontSizeMultiplier={1.2}>
            {uploading ? "Uploading…" : "Record"}
          </Text>
        </Pressable>
      ) : null}

      {visible && (uiState === "recording" || uiState === "paused") ? (
        <View
          style={[styles.liveChip, uiState === "paused" ? styles.livePaused : null]}
          accessibilityLabel={
            uiState === "paused" ? "Recording paused" : "Recording in progress"
          }
        >
          <Animated.View
            style={[
              styles.dot,
              uiState === "paused" ? styles.dotPaused : null,
              uiState === "recording" ? { opacity: pulse } : null,
            ]}
          />
          <Text style={styles.timerLabel} maxFontSizeMultiplier={1.2}>
            {uiState === "paused" ? `REC paused ${time}` : `REC ${time}`}
          </Text>
          {uiState === "recording" && canPause ? (
            <Pressable
              onPress={onPause}
              hitSlop={6}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Pause recording"
            >
              <Icon name="pause" size={12} color={meetingTheme.white} />
            </Pressable>
          ) : uiState === "paused" && canPause ? (
            <Pressable
              onPress={onResume}
              hitSlop={6}
              style={[styles.iconBtn, styles.resumeBtn]}
              accessibilityRole="button"
              accessibilityLabel="Resume recording"
            >
              <Icon name="play" size={12} color={meetingTheme.white} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={onStop}
            hitSlop={6}
            style={[styles.iconBtn, styles.stopBtn]}
            accessibilityRole="button"
            accessibilityLabel="Stop recording"
          >
            <Icon name="stop" size={11} color={meetingTheme.white} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** @deprecated Prefer RecordingBar with uiState props. */
export function MeetingRecordingBarLegacy(props: {
  active: boolean;
  peerActive?: boolean;
  onStop?: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  useEffect(() => {
    if (!props.active) {
      startedAt.current = null;
      setElapsed(0);
      return;
    }
    startedAt.current = Date.now();
    const id = setInterval(() => {
      if (!startedAt.current) return;
      setElapsed(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [props.active]);
  return (
    <RecordingBar
      visible={props.active || !!props.peerActive}
      uiState={props.active ? "recording" : "idle"}
      elapsedSeconds={elapsed}
      peerRecording={!!props.peerActive && !props.active}
      onStart={() => {}}
      onPause={() => {}}
      onResume={() => {}}
      onStop={() => props.onStop?.()}
    />
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  qualityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 3,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  qualityChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  qualityChipActive: {
    backgroundColor: meetingTheme.navy,
  },
  qualityText: {
    color: "rgba(255, 255, 255, 0.75)",
    fontSize: 11,
    fontWeight: "700",
  },
  qualityTextActive: {
    color: meetingTheme.white,
  },
  chromeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  peerChip: {
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  peerLabel: {
    color: "rgba(255, 255, 255, 0.85)",
    fontSize: 11,
    fontWeight: "700",
  },
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#dc2626",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.55)",
    shadowColor: "#dc2626",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  disabled: { opacity: 0.55 },
  startLabel: {
    color: meetingTheme.white,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.45)",
  },
  livePaused: {
    borderColor: "rgba(250, 204, 21, 0.5)",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#ef4444",
  },
  dotPaused: {
    backgroundColor: "#facc15",
  },
  timerLabel: {
    color: meetingTheme.white,
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  iconBtn: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  resumeBtn: {
    backgroundColor: "rgba(34, 197, 94, 0.35)",
    borderColor: "rgba(34, 197, 94, 0.55)",
  },
  stopBtn: {
    backgroundColor: "#b91c1c",
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
});
