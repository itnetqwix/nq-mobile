/**
 * Recording control cluster — web `MeetingRecordControl` chrome parity.
 */

import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { meetingTheme } from "../meetingTheme";
import type { RecordingUiState } from "../useInstantLessonRecording";
import type { RecordingQualityTiers } from "../recordingQuality";
import { Icon } from "@/components/ui";

type Props = {
  visible: boolean;
  uiState: RecordingUiState;
  elapsedSeconds: number;
  disabled?: boolean;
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
  /** LiveKit server egress — no client stop. */
  canStop?: boolean;
  /** LiveKit egress failed — nothing is being saved. */
  failed?: boolean;
  /** LiveKit server recording confirmed live — chip for trainer and trainee. */
  serverLive?: boolean;
};

export function tierLabel(tier: RecordingQualityTiers): string {
  return tier === "2k" ? "2K" : tier;
}

export function RecordingBar({
  visible,
  uiState,
  elapsedSeconds: _elapsedSeconds,
  disabled = false,
  qualityOptions = [],
  selectedQuality = null,
  onSelectQuality,
  onStart,
  onPause,
  onResume,
  onStop,
  canPause = true,
  canStop = true,
  failed = false,
  serverLive = false,
}: Props) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (uiState !== "recording" && !serverLive) {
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
  }, [pulse, uiState, serverLive]);

  if (failed) {
    return (
      <View style={styles.wrap} pointerEvents="box-none">
        <View
          style={styles.failedChip}
          accessibilityRole="alert"
          accessibilityLabel="Recording failed. The lesson continues but is not being recorded."
        >
          <Text style={styles.timerLabel} maxFontSizeMultiplier={1.2}>
            Recording failed
          </Text>
        </View>
      </View>
    );
  }

  if (serverLive) {
    return (
      <View style={styles.wrap} pointerEvents="box-none">
        <View
          style={styles.liveChip}
          accessibilityRole="text"
          accessibilityLabel="This lesson is being recorded"
          accessibilityLiveRegion="polite"
        >
          <Animated.View style={[styles.dot, { opacity: pulse }]} />
          <Text style={styles.timerLabel} maxFontSizeMultiplier={1.2}>
            Recording
          </Text>
        </View>
      </View>
    );
  }

  if (!visible) return null;

  const showQualityPicker =
    visible &&
    uiState === "idle" &&
    qualityOptions.length > 1 &&
    !!onSelectQuality;
  const showStart = visible && uiState === "idle";
  const showStarting = visible && uiState === "starting";
  const showLiveControls =
    visible &&
    (uiState === "recording" || uiState === "paused") &&
    (canPause || canStop);

  // LiveKit server egress: indicator is the PiP badge only — nothing in top chrome.
  if (!showQualityPicker && !showStart && !showStarting && !showLiveControls) {
    return null;
  }

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {showQualityPicker ? (
        // One chip that cycles tiers — a full tier row overflowed the top bar on phones.
        <Pressable
          onPress={() => {
            const current = selectedQuality ?? qualityOptions[0];
            const idx = qualityOptions.indexOf(current);
            onSelectQuality?.(qualityOptions[(idx + 1) % qualityOptions.length]);
          }}
          hitSlop={8}
          style={[styles.chromeChip, styles.qualityCycleChip]}
          accessibilityRole="button"
          accessibilityLabel={`Recording quality ${tierLabel(
            selectedQuality ?? qualityOptions[0]
          )}. Tap to change.`}
        >
          <Text style={styles.qualityTextActive} maxFontSizeMultiplier={1.2}>
            {tierLabel(selectedQuality ?? qualityOptions[0])}
          </Text>
          <Icon name="chevron-down" size={11} color={meetingTheme.chromeIcon} />
        </Pressable>
      ) : null}

      {showStart ? (
        <Pressable
          onPress={onStart}
          disabled={disabled}
          style={[styles.startBtn, disabled && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="Record lesson"
        >
          <Icon name="radio-button-on" size={12} color={meetingTheme.white} />
          <Text style={styles.startLabel} maxFontSizeMultiplier={1.2}>
            Record
          </Text>
        </Pressable>
      ) : null}

      {/* Saving is background work: nothing is shown for it mid-lesson. */}
      {showStarting ? (
        <View
          style={styles.busyChip}
          accessibilityRole="progressbar"
          accessibilityLabel="Starting recording"
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator size="small" color={meetingTheme.chromeIcon} />
          <Text style={styles.busyLabel} maxFontSizeMultiplier={1.2}>
            Starting…
          </Text>
        </View>
      ) : null}

      {/* Live indicator lives on the self PiP (recording icon only). Top chrome
          keeps pause/stop for legacy client capture — never REC/00:00 text. */}
      {showLiveControls ? (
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
          {uiState === "recording" && canPause ? (
            <Pressable
              onPress={onPause}
              hitSlop={6}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Pause recording"
            >
              <Icon name="pause" size={12} color={meetingTheme.chromeIcon} />
            </Pressable>
          ) : uiState === "paused" && canPause ? (
            <Pressable
              onPress={onResume}
              hitSlop={6}
              style={[styles.iconBtn, styles.resumeBtn]}
              accessibilityRole="button"
              accessibilityLabel="Resume recording"
            >
              <Icon name="play" size={12} color={meetingTheme.chromeIcon} />
            </Pressable>
          ) : null}
          {canStop ? (
            <Pressable
              onPress={onStop}
              hitSlop={6}
              style={[styles.iconBtn, styles.stopBtn]}
              accessibilityRole="button"
              accessibilityLabel="Stop recording"
            >
              <Icon name="stop" size={11} color={meetingTheme.white} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  qualityCycleChip: {
    gap: 4,
    paddingHorizontal: 9,
  },
  qualityTextActive: {
    color: meetingTheme.chromeIcon,
    fontSize: 11,
    fontWeight: "700",
  },
  chromeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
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
  busyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
  },
  busyLabel: {
    color: meetingTheme.chromeIcon,
    fontSize: 11,
    fontWeight: "700",
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBtnBg,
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
    color: meetingTheme.chromeIcon,
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  failedChip: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.5)",
  },
  iconBtn: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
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
