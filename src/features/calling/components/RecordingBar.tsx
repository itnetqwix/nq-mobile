/**
 * Recording control cluster for live lessons (chrome, not over video tiles).
 */

import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { meetingTheme } from "../meetingTheme";
import type { RecordingUiState } from "../useInstantLessonRecording";

type Props = {
  visible: boolean;
  uiState: RecordingUiState;
  elapsedSeconds: number;
  uploading?: boolean;
  disabled?: boolean;
  peerRecording?: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
};

function formatElapsed(total: number) {
  const mins = Math.floor(Math.max(0, total) / 60);
  const secs = Math.max(0, total) % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RecordingBar({
  visible,
  uiState,
  elapsedSeconds,
  uploading = false,
  disabled = false,
  peerRecording = false,
  onStart,
  onPause,
  onResume,
  onStop,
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

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {peerRecording && uiState === "idle" ? (
        <View style={[styles.chip, styles.peerChip]}>
          <Text style={styles.label}>They’re recording</Text>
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
          <Ionicons name="radio-button-on" size={16} color={meetingTheme.white} />
          <Text style={styles.startLabel}>{uploading ? "Saving…" : "Record"}</Text>
        </Pressable>
      ) : null}

      {visible && (uiState === "recording" || uiState === "paused") ? (
        <View
          style={[
            styles.liveChip,
            uiState === "paused" ? styles.livePaused : null,
          ]}
        >
          <Animated.View
            style={[
              styles.dot,
              uiState === "paused" ? styles.dotPaused : null,
              uiState === "recording" ? { opacity: pulse } : null,
            ]}
          />
          <Text style={styles.label}>
            {uiState === "paused" ? `REC paused ${time}` : `REC ${time}`}
          </Text>
          {uiState === "recording" ? (
            <Pressable onPress={onPause} hitSlop={6} style={styles.iconBtn}>
              <Ionicons name="pause" size={14} color={meetingTheme.white} />
            </Pressable>
          ) : (
            <Pressable onPress={onResume} hitSlop={6} style={[styles.iconBtn, styles.resumeBtn]}>
              <Ionicons name="play" size={14} color={meetingTheme.white} />
            </Pressable>
          )}
          <Pressable onPress={onStop} hitSlop={6} style={[styles.iconBtn, styles.stopBtn]}>
            <Ionicons name="stop" size={14} color={meetingTheme.white} />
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
    gap: 8,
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
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#dc2626",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.55)",
  },
  disabled: { opacity: 0.55 },
  startLabel: {
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "800",
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 34,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.72)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.45)",
  },
  livePaused: {
    borderColor: "rgba(250,204,21,0.5)",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.recordingDot,
  },
  dotPaused: {
    backgroundColor: "#facc15",
  },
  label: {
    color: meetingTheme.white,
    fontSize: 12,
    fontFamily: "Menlo",
    fontWeight: "700",
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  resumeBtn: {
    backgroundColor: "rgba(34,197,94,0.35)",
  },
  stopBtn: {
    backgroundColor: meetingTheme.noticeBanner,
  },
});
