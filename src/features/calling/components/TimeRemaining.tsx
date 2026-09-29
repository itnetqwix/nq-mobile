/**
 * TimeRemaining — RN port of web `MeetingTimeRemaining`.
 *
 * Compact chrome chip matching website live-lesson timer:
 *   > 5 min  → green
 *   1–5 min  → orange
 *   < 1 min  → red
 * Coach gets icon-only Start/Pause/Resume (Stop on instant). Label text is
 * hidden except the “Starting” countdown state — same as web CSS.
 */

import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Icon } from "@/components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import type { LessonTimerStatus } from "../useLessonTimer";
import { meetingTheme } from "../meetingTheme";
import {
  formatTimerSeconds,
  resolveTimerDisplay,
  timerThresholdColor,
} from "./timeRemainingLogic";

type Warning = null | "five" | "two" | "one" | "thirty";

type Props = {
  remainingSeconds: number | null;
  status: LessonTimerStatus;
  bothUsersJoined: boolean;
  /** True when the displayed value is server-authoritative. */
  isAuthoritative?: boolean;
  showCoachControls?: boolean;
  variant?: "scheduled" | "instant";
  onStart?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onCrossThreshold?: (key: "five" | "two" | "one" | "thirty") => void;
  topInset?: number;
  /** Kept for a11y / callers; not painted on the pill (web hides it). */
  timerLabel?: string;
  alignRight?: boolean;
  leadingTools?: React.ReactNode;
  toolbarSlot?: React.ReactNode;
  stackToolbarBelowTimer?: boolean;
  /** Partner-disconnect copy — shown under the pill, not inside it. */
  statusHint?: string | null;
  startingInSeconds?: number | null;
};

export function TimeRemaining({
  remainingSeconds,
  status,
  bothUsersJoined,
  isAuthoritative = true,
  showCoachControls,
  variant = "scheduled",
  onStart,
  onPause,
  onResume,
  onCrossThreshold,
  topInset = 20,
  timerLabel = "Time remaining",
  alignRight = false,
  leadingTools,
  toolbarSlot,
  stackToolbarBelowTimer = false,
  statusHint,
  startingInSeconds = null,
}: Props) {
  const reduceMotion = useReduceMotion();
  const [color, setColor] = useState(meetingTheme.success);
  const [warning, setWarning] = useState<Warning>(null);
  const [justStarted, setJustStarted] = useState(false);
  const lastSeconds = useRef<number | null>(null);
  const prevStatusRef = useRef(status);

  const pulse = useSharedValue(1);
  const startedScale = useSharedValue(1);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev === status || status !== "running") return;
    setJustStarted(true);
    const t = setTimeout(() => setJustStarted(false), 1800);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 1;
      return;
    }
    if (!(bothUsersJoined && status === "waiting" && remainingSeconds == null && (startingInSeconds ?? 0) > 0)) {
      pulse.value = withTiming(1, { duration: 160 });
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 500, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 500, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [bothUsersJoined, status, remainingSeconds, startingInSeconds, reduceMotion, pulse]);

  useEffect(() => {
    if (reduceMotion || !justStarted) {
      startedScale.value = 1;
      return;
    }
    startedScale.value = withSequence(
      withTiming(1.12, { duration: 0 }),
      withTiming(1, { duration: 550, easing: Easing.out(Easing.ease) })
    );
  }, [justStarted, reduceMotion, startedScale]);

  useEffect(() => {
    setColor(timerThresholdColor(remainingSeconds, bothUsersJoined, meetingTheme));

    const hasAuth =
      typeof remainingSeconds === "number" && !Number.isNaN(remainingSeconds);
    if (!hasAuth) return;

    const s = Math.max(0, Math.floor(remainingSeconds!));
    const prev = lastSeconds.current;
    lastSeconds.current = s;
    if (prev == null || !onCrossThreshold) return;

    if (prev > 5 * 60 && s <= 5 * 60 && s > 0) {
      setWarning("five");
      onCrossThreshold("five");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev > 2 * 60 && s <= 2 * 60 && s > 0) {
      setWarning("two");
      onCrossThreshold("two");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev > 60 && s <= 60 && s > 0) {
      setWarning("one");
      onCrossThreshold("one");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev > 30 && s <= 30 && s > 0) {
      setWarning("thirty");
      onCrossThreshold("thirty");
      setTimeout(() => setWarning(null), 3000);
    }
  }, [remainingSeconds, bothUsersJoined, onCrossThreshold]);

  const waitingForStart =
    bothUsersJoined &&
    status === "waiting" &&
    remainingSeconds == null &&
    startingInSeconds != null &&
    startingInSeconds > 0;

  const display = resolveTimerDisplay({
    waitingForStart,
    startingInSeconds,
    bothUsersJoined,
    remainingSeconds,
    status,
  });

  const ariaLabel = waitingForStart
    ? `Lesson starts in ${startingInSeconds} seconds`
    : `${timerLabel}: ${display}`;

  const hasLeading = !!leadingTools;
  const hasToolbar = !!toolbarSlot;

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value * startedScale.value }],
  }));

  const timerPill = (
    <Animated.View
      accessibilityLabel={ariaLabel}
      style={[
        styles.pill,
        hasLeading && alignRight && styles.pillRight,
        waitingForStart && styles.pillStarting,
        justStarted && styles.pillStarted,
        pillAnimStyle,
      ]}
    >
      {waitingForStart ? (
        <Text style={styles.startingLabel} maxFontSizeMultiplier={1.2}>
          Starting
        </Text>
      ) : null}
      <Text style={[styles.value, { color }]} maxFontSizeMultiplier={1.2}>
        {display}
      </Text>
      {!isAuthoritative && remainingSeconds != null ? (
        <Text style={styles.syncHint} accessibilityLabel="Matching server time">
          …
        </Text>
      ) : null}

      {showCoachControls && status === "waiting" && onStart ? (
        <CoachIconBtn
          icon="play"
          color={meetingTheme.success}
          label="Start lesson timer"
          onPress={onStart}
        />
      ) : null}
      {showCoachControls && status === "running" && onPause ? (
        <CoachIconBtn
          icon="pause"
          color={variant === "instant" ? meetingTheme.timerStop : meetingTheme.warning}
          label={variant === "instant" ? "Stop timer" : "Pause timer"}
          onPress={onPause}
        />
      ) : null}
      {showCoachControls && status === "paused" && onResume ? (
        <CoachIconBtn
          icon="play"
          color={meetingTheme.infoBlue}
          label="Resume timer"
          onPress={onResume}
        />
      ) : null}
    </Animated.View>
  );

  return (
    <View
      style={[
        styles.wrap,
        { top: topInset },
        alignRight && !hasLeading && !hasToolbar && styles.wrapRight,
        (hasLeading || hasToolbar) && styles.wrapSplit,
        alignRight && !hasLeading && hasToolbar && styles.wrapToolsRight,
        stackToolbarBelowTimer && hasToolbar && styles.wrapStacked,
      ]}
      pointerEvents="box-none"
    >
      {hasLeading ? <View style={styles.leading}>{leadingTools}</View> : null}
      {hasToolbar && stackToolbarBelowTimer ? (
        <View style={[styles.stackedToolbarColumn, alignRight && styles.stackedToolbarColumnRight]}>
          {timerPill}
          {statusHint ? <Text style={styles.statusHintBelow}>{statusHint}</Text> : null}
          <View style={[styles.toolbar, styles.toolbarBelowTimer, alignRight && styles.toolbarRight]}>
            {toolbarSlot}
          </View>
        </View>
      ) : hasToolbar ? (
        <View style={[styles.toolbar, alignRight && styles.toolbarRight]}>
          {toolbarSlot}
          <View>
            {timerPill}
            {statusHint ? <Text style={styles.statusHintBelow}>{statusHint}</Text> : null}
          </View>
        </View>
      ) : (
        <View>
          {timerPill}
          {statusHint ? <Text style={styles.statusHintBelow}>{statusHint}</Text> : null}
        </View>
      )}

      {warning === "thirty" && (
        <View style={[styles.toast, { backgroundColor: meetingTheme.danger }]}>
          <Text style={styles.toastText}>Session ending in about 30 seconds.</Text>
        </View>
      )}
    </View>
  );
}

function CoachIconBtn({
  icon,
  color,
  label,
  onPress,
}: {
  icon: "play" | "pause";
  color: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.coachBtn, { backgroundColor: color }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
    >
      <Icon name={icon} size={13} color={meetingTheme.white} strokeWidth={2.4} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 50,
    elevation: 10,
  },
  wrapRight: {
    alignItems: "flex-end",
    paddingRight: 8,
  },
  wrapSplit: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  wrapToolsRight: {
    justifyContent: "flex-end",
  },
  wrapStacked: {
    alignItems: "flex-end",
  },
  stackedToolbarColumn: {
    flex: 1,
    alignItems: "flex-start",
    gap: 6,
  },
  stackedToolbarColumnRight: {
    alignItems: "flex-end",
  },
  toolbarBelowTimer: {
    flex: 0,
    paddingHorizontal: 0,
  },
  leading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    gap: 6,
    paddingHorizontal: 8,
    flexShrink: 1,
  },
  toolbarRight: {
    marginLeft: "auto",
    justifyContent: "flex-end",
  },
  pillRight: {
    marginLeft: "auto",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 30,
    paddingVertical: 0,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: meetingTheme.chipDefaultBg,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  pillStarting: {
    borderColor: "rgba(46, 204, 113, 0.55)",
  },
  pillStarted: {
    borderColor: "rgba(46, 204, 113, 0.85)",
    shadowColor: "#22C55E",
    shadowOpacity: 0.45,
    shadowRadius: 10,
  },
  startingLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "rgba(46, 204, 113, 0.95)",
  },
  value: {
    fontSize: 12,
    fontFamily: "Menlo",
    fontWeight: "700",
    letterSpacing: 0.5,
    minWidth: 40,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  syncHint: {
    fontSize: 10,
    color: "rgba(255, 255, 255, 0.45)",
    fontStyle: "italic",
  },
  statusHintBelow: {
    marginTop: 4,
    fontSize: 10,
    color: meetingTheme.textMuted,
    maxWidth: 180,
    textAlign: "right",
  },
  coachBtn: {
    marginLeft: 2,
    width: 22,
    height: 22,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.85)",
  },
  toast: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  toastText: {
    color: meetingTheme.white,
    fontSize: 13,
  },
});

export { formatTimerSeconds };
