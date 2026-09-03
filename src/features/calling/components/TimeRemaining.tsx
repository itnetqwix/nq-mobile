/**
 * TimeRemaining — RN port of
 * `nq-frontend-main/app/components/portrait-calling/time-remaining.jsx`.
 *
 * Reads `useLessonTimer` (backend-authoritative seconds) and renders a
 * monospace mm:ss pill with the same colour transitions as the web:
 *   > 5 min  → green
 *   1–5 min  → orange
 *   < 1 min  → red
 *
 * Coach (trainer) gets inline Start/Pause/Resume controls. For instant lessons
 * the pause action label flips to "Stop" — same web ux.
 */

import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { LessonTimerStatus } from "../useLessonTimer";
import { meetingTheme } from "../meetingTheme";

const FIVE_MIN = 5 * 60;
const TWO_MIN = 2 * 60;
const ONE_MIN = 60;
const ALMOST_DONE = 30;

function format(seconds: number | null): string {
  if (seconds == null || Number.isNaN(seconds) || seconds < 0) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type Warning = null | "five" | "two" | "one" | "thirty";

type Props = {
  remainingSeconds: number | null;
  status: LessonTimerStatus;
  bothUsersJoined: boolean;
  /** True when the displayed value is server-authoritative. When false we're
   *  on the local fallback countdown and show a tiny "syncing…" hint. */
  isAuthoritative?: boolean;
  showCoachControls?: boolean;
  variant?: "scheduled" | "instant";
  onStart?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  /** Optional callback fired when the timer crosses 5 / 2 / 1 / 0.5 minute marks.
   *  Wired by the meeting screen so we can emit in-app notifications or modals. */
  onCrossThreshold?: (key: "five" | "two" | "one" | "thirty") => void;
  /** Safe-area top offset for floating chrome. */
  topInset?: number;
  /** Pill label (default "Time remaining"; instant lessons use "Lesson time"). */
  timerLabel?: string;
  /** When true, anchor pill to top-right (meeting screen). */
  alignRight?: boolean;
  /** Icons placed on the left of the timer row (lock, screenshot, …). */
  leadingTools?: React.ReactNode;
  /** Trainee toolbar chips (record, extend) shown beside the timer pill on the right. */
  toolbarSlot?: React.ReactNode;
  /** Shown under the timer when paused/running due to partner disconnect. */
  statusHint?: string | null;
  /** Pre-LIVE shared countdown (after both VIDEO_READY). */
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
  statusHint,
  startingInSeconds = null,
}: Props) {
  const [color, setColor] = useState(meetingTheme.success);
  const [warning, setWarning] = useState<Warning>(null);
  const lastSeconds = useRef<number | null>(null);

  useEffect(() => {
    const hasAuth =
      typeof remainingSeconds === "number" && !Number.isNaN(remainingSeconds);
    if (!hasAuth) {
      setColor(bothUsersJoined ? meetingTheme.success : meetingTheme.timerWaiting);
      return;
    }
    const s = Math.max(0, Math.floor(remainingSeconds!));
    if (s > FIVE_MIN) setColor(meetingTheme.success);
    else if (s > ONE_MIN) setColor(meetingTheme.warning);
    else setColor(meetingTheme.danger);

    const prev = lastSeconds.current;
    lastSeconds.current = s;
    if (prev != null && prev > FIVE_MIN && s <= FIVE_MIN && s > 0) {
      setWarning("five");
      onCrossThreshold?.("five");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev != null && prev > TWO_MIN && s <= TWO_MIN && s > 0) {
      setWarning("two");
      onCrossThreshold?.("two");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev != null && prev > ONE_MIN && s <= ONE_MIN && s > 0) {
      setWarning("one");
      onCrossThreshold?.("one");
      setTimeout(() => setWarning(null), 5000);
    } else if (prev != null && prev > ALMOST_DONE && s <= ALMOST_DONE && s > 0) {
      setWarning("thirty");
      onCrossThreshold?.("thirty");
      setTimeout(() => setWarning(null), 3000);
    }
  }, [remainingSeconds, bothUsersJoined, onCrossThreshold]);

  const waitingForStart =
    bothUsersJoined &&
    status === "waiting" &&
    remainingSeconds == null &&
    startingInSeconds != null &&
    startingInSeconds > 0;

  const display = waitingForStart
    ? `0:${String(startingInSeconds).padStart(2, "0")}`
    : !bothUsersJoined && remainingSeconds == null && status === "waiting"
      ? "00:00"
      : format(remainingSeconds);

  /**
   * `leadingTools` is `React.ReactNode` which TS treats as potentially
   * `0 | ""` — both of those are invalid as RN style array entries (they
   * pass through and trip the View overload check). Coerce to a strict
   * boolean before using as a short-circuit guard.
   */
  const hasLeading = !!leadingTools;
  const hasToolbar = !!toolbarSlot;

  return (
    <View
      style={[
        styles.wrap,
        { top: topInset },
        alignRight && !hasLeading && !hasToolbar && styles.wrapRight,
        (hasLeading || hasToolbar) && styles.wrapSplit,
      ]}
      pointerEvents="box-none"
    >
      {hasLeading ? <View style={styles.leading}>{leadingTools}</View> : null}
      {hasToolbar ? (
        <View style={[styles.toolbar, alignRight && styles.toolbarRight]}>
          {toolbarSlot}
          <View style={[styles.pill, styles.pillCompact]}>
            <Text style={styles.label}>{waitingForStart ? "Starting" : timerLabel}</Text>
            <Text style={[styles.value, { color }]}>{display}</Text>
            {!isAuthoritative && remainingSeconds != null && (
              <Text style={styles.syncHint} accessibilityLabel="Matching server time">
                syncing…
              </Text>
            )}
            {statusHint ? <Text style={styles.statusHint}>{statusHint}</Text> : null}

            {showCoachControls && status === "waiting" && (
              <CoachBtn label="Start" color={meetingTheme.success} onPress={onStart} />
            )}
            {showCoachControls && status === "running" && (
              <CoachBtn
                label={variant === "instant" ? "Stop" : "Pause"}
                color={variant === "instant" ? meetingTheme.timerStop : meetingTheme.warning}
                onPress={onPause}
              />
            )}
            {showCoachControls && status === "paused" && (
              <CoachBtn label="Resume" color={meetingTheme.infoBlue} onPress={onResume} />
            )}
          </View>
        </View>
      ) : (
      <View style={[styles.pill, hasLeading && alignRight && styles.pillRight]}>
        <Text style={styles.label}>{waitingForStart ? "Starting" : timerLabel}</Text>
        <Text style={[styles.value, { color }]}>{display}</Text>
        {!isAuthoritative && remainingSeconds != null && (
          <Text style={styles.syncHint} accessibilityLabel="Matching server time">
            syncing…
          </Text>
        )}
        {statusHint ? <Text style={styles.statusHint}>{statusHint}</Text> : null}

        {showCoachControls && status === "waiting" && (
          <CoachBtn label="Start" color={meetingTheme.success} onPress={onStart} />
        )}
        {showCoachControls && status === "running" && (
          <CoachBtn
            label={variant === "instant" ? "Stop" : "Pause"}
            color={variant === "instant" ? meetingTheme.timerStop : meetingTheme.warning}
            onPress={onPause}
          />
        )}
        {showCoachControls && status === "paused" && (
          <CoachBtn label="Resume" color={meetingTheme.infoBlue} onPress={onResume} />
        )}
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

function CoachBtn({
  label,
  color,
  onPress,
}: {
  label: string;
  color: string;
  onPress?: () => void;
}) {
  if (!onPress) return null;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.coachBtn, { backgroundColor: color }]}
      accessibilityRole="button"
    >
      <Text style={styles.coachBtnText}>{label}</Text>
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
    paddingRight: 12,
  },
  wrapSplit: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 10,
  },
  leading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    flex: 1,
  },
  toolbarRight: {
    justifyContent: "flex-end",
  },
  pillRight: {
    marginLeft: "auto",
  },
  pillCompact: {
    minHeight: 34,
    paddingVertical: 0,
    paddingHorizontal: 12,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 34,
    paddingVertical: 0,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: meetingTheme.barBg,
    borderWidth: 1,
    borderColor: meetingTheme.barBorder,
    shadowColor: meetingTheme.pipShadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 4,
    elevation: 2,
  },
  label: {
    fontSize: 12,
    color: meetingTheme.textMuted,
    fontWeight: "600",
  },
  value: {
    fontSize: 16,
    fontFamily: "Menlo",
    fontWeight: "700",
    letterSpacing: 1,
    minWidth: 52,
    textAlign: "center",
  },
  syncHint: {
    fontSize: 11,
    color: meetingTheme.syncHint,
    fontStyle: "italic",
    marginLeft: 4,
  },
  statusHint: {
    fontSize: 10,
    color: meetingTheme.textMuted,
    marginLeft: 4,
    maxWidth: 140,
  },
  coachBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    marginLeft: 6,
  },
  coachBtnText: {
    color: meetingTheme.white,
    fontWeight: "700",
    fontSize: 12,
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
