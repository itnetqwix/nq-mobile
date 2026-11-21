import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";

import { meetingTheme } from "../meetingTheme";
import { Icon } from "@/components/ui";
import {
  bumpScrubCounter,
  logScrub,
  scrubDebugEndSession,
  scrubDebugResetSession,
} from "../clipScrubDebug";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type ControlMetrics = {
  trackHeight: number;
  trackRowHeight: number;
  thumbSize: number;
  playBtnSize: number;
  playIconSize: number;
};

/** Web MeetingClipControls: 28px play, 3px scrub, ~18px scrub row. */
function getControlMetrics(size: "default" | "compact" | "slim"): ControlMetrics {
  if (size === "slim") {
    return {
      trackHeight: 3,
      trackRowHeight: 18,
      thumbSize: 12,
      playBtnSize: 28,
      playIconSize: 14,
    };
  }
  const compact = size === "compact";
  const trackHeight = compact ? 4 : 5;
  const thumbSize = compact ? 14 : 16;
  const playBtnSize = compact ? 32 : 36;
  const trackRowHeight = Math.max(thumbSize + 12, compact ? 36 : 44);
  return {
    trackHeight,
    trackRowHeight,
    thumbSize,
    playBtnSize,
    playIconSize: compact ? 14 : 16,
  };
}

type Props = {
  isPlaying: boolean;
  progressSeconds: number;
  durationSeconds: number;
  onTogglePlay: () => void;
  /** `commit` false while scrubbing; true on release / tap. */
  onSeek: (seconds: number, commit?: boolean) => void;
  disabled?: boolean;
  /** When false, timeline is display-only (locked dual-clip / trainee follow). */
  seekEnabled?: boolean;
  /** Web `meeting-clip-pane-controls--ro`: hide play, visual timeline only. */
  readOnly?: boolean;
  bottomOffset?: number;
  /** `inline` anchors to parent pane; `floating` uses absolute bottom on meeting surface. */
  variant?: "floating" | "inline";
  showExpand?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  size?: "default" | "compact" | "slim";
  hideTimeLabels?: boolean;
  onLightBackground?: boolean;
  /** 0–1 how far media is buffered (YouTube-style grey track). */
  bufferedFraction?: number;
};

/** Clip timeline (play/pause/replay + scrub). Trainee uses readOnly / seekEnabled=false. */
export function ClipPlaybackControls({
  isPlaying,
  progressSeconds,
  durationSeconds,
  onTogglePlay,
  onSeek,
  disabled,
  seekEnabled = true,
  readOnly = false,
  bottomOffset = 108,
  variant = "floating",
  showExpand,
  isExpanded,
  onToggleExpand,
  size = "default",
  hideTimeLabels = false,
  onLightBackground = false,
  bufferedFraction,
}: Props) {
  const metrics = useMemo(() => getControlMetrics(size), [size]);
  const light = onLightBackground && variant !== "inline";
  const webDock = variant === "inline" && size === "slim";
  const atClipEnd =
    !isPlaying &&
    durationSeconds > 0 &&
    progressSeconds >= durationSeconds - 0.25;
  const trackWidthRef = useRef(1);
  const trackPageXRef = useRef(0);
  const trackRef = useRef<ViewInstance>(null);
  const [trackWidthPx, setTrackWidthPx] = useState(1);
  const [scrubbing, setScrubbing] = useState(false);
  /** Label/a11y only — not updated per pan move (that was the re-render storm). */
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const max = Math.max(durationSeconds, 0.01);
  const canSeek = !disabled && seekEnabled && !readOnly;
  const showPlay = !readOnly;
  const showTimes = !hideTimeLabels;
  const flankingTimes = webDock || (variant === "inline" && size === "slim");

  const scrubSecSV = useSharedValue(progressSeconds);
  const scrubbingSV = useSharedValue(0);
  const maxSV = useSharedValue(max);
  const trackWidthSV = useSharedValue(trackWidthPx);
  const trackPageXSV = useSharedValue(0);
  const thumbSizeSV = useSharedValue(metrics.thumbSize);
  const lastPublishAtSV = useSharedValue(0);
  // Latest `onSeek` without rebuilding the gesture: the parent hands over a new callback on every
  // render, and re-creating the Pan mid-drag drops touch events.
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const scrubInFlightRef = useRef(false);
  const lastScrubSecRef = useRef(0);

  useEffect(() => {
    maxSV.value = max;
  }, [max, maxSV]);

  useEffect(() => {
    trackWidthSV.value = trackWidthPx;
  }, [trackWidthPx, trackWidthSV]);

  useEffect(() => {
    thumbSizeSV.value = metrics.thumbSize;
  }, [metrics.thumbSize, thumbSizeSV]);

  useEffect(() => {
    if (scrubbingSV.value > 0.5) return;
    scrubSecSV.value = Math.min(Math.max(progressSeconds, 0), max);
  }, [max, progressSeconds, scrubSecSV, scrubbingSV]);

  const labelSec = Math.min(Math.max(scrubSeconds ?? progressSeconds, 0), max);

  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (Number.isFinite(x)) {
        trackPageXRef.current = x;
        trackPageXSV.value = x;
      }
      if (width > 0) {
        trackWidthRef.current = width;
        trackWidthSV.value = width;
        setTrackWidthPx((prev) => (prev === width ? prev : width));
      }
    });
  }, [trackPageXSV, trackWidthSV]);

  const publishSeek = useCallback(
    (sec: number, commit: boolean) => {
      bumpScrubCounter("gestureMove");
      logScrub(
        "gesture",
        commit ? "seek-commit" : "seek-move",
        {
          sec: Number(sec.toFixed(3)),
          trackW: Math.round(trackWidthRef.current),
          ratio: Number((sec / max).toFixed(3)),
          canSeek,
        },
        { key: commit ? "commit" : "move", force: commit }
      );
      lastScrubSecRef.current = sec;
      onSeekRef.current(sec, commit);
    },
    [canSeek, max]
  );

  const beginScrub = useCallback(
    (pageX: number) => {
      scrubDebugResetSession("timeline-drag");
      measureTrack();
      scrubInFlightRef.current = true;
      setScrubbing(true);
      scrubbingSV.value = 1;
      const w = trackWidthRef.current || 1;
      const sec = Math.max(
        0,
        Math.min(max, ((pageX - trackPageXRef.current) / w) * max)
      );
      scrubSecSV.value = sec;
      setScrubSeconds(sec);
      logScrub(
        "gesture",
        "begin",
        {
          pageX: Math.round(pageX),
          trackX: Math.round(trackPageXRef.current),
          trackW: Math.round(trackWidthRef.current),
          duration: Number(max.toFixed(3)),
          canSeek,
        },
        { force: true }
      );
      publishSeek(sec, false);
    },
    [canSeek, max, measureTrack, publishSeek, scrubSecSV, scrubbingSV]
  );

  const endScrub = useCallback(
    (pageX: number) => {
      const w = trackWidthRef.current || 1;
      const sec = Math.max(
        0,
        Math.min(max, ((pageX - trackPageXRef.current) / w) * max)
      );
      scrubSecSV.value = sec;
      scrubInFlightRef.current = false;
      publishSeek(sec, true);
      setScrubbing(false);
      scrubbingSV.value = 0;
      setScrubSeconds(null);
      scrubDebugEndSession("timeline-release");
    },
    [max, publishSeek, scrubSecSV, scrubbingSV]
  );

  const cancelScrub = useCallback(() => {
    logScrub("gesture", "cancel", {}, { force: true });
    scrubDebugEndSession("timeline-cancel");
    // A cancelled drag (finger slid off vertically) still has to release the peer from scrubbing.
    if (scrubInFlightRef.current) {
      scrubInFlightRef.current = false;
      onSeekRef.current(lastScrubSecRef.current, true);
    }
    setScrubbing(false);
    scrubbingSV.value = 0;
    setScrubSeconds(null);
  }, [scrubbingSV]);

  const tapSeekAt = useCallback(
    (pageX: number) => {
      scrubDebugResetSession("timeline-tap");
      trackRef.current?.measureInWindow((x, _y, width) => {
        if (Number.isFinite(x)) {
          trackPageXRef.current = x;
          trackPageXSV.value = x;
        }
        if (width > 0) {
          trackWidthRef.current = width;
          trackWidthSV.value = width;
          setTrackWidthPx((prev) => (prev === width ? prev : width));
        }
        const w = trackWidthRef.current || 1;
        const sec = Math.max(
          0,
          Math.min(max, ((pageX - trackPageXRef.current) / w) * max)
        );
        scrubSecSV.value = sec;
        setScrubSeconds(sec);
        bumpScrubCounter("gestureMove");
        logScrub(
          "gesture",
          "seek-tap",
          {
            sec: Number(sec.toFixed(3)),
            pageX: Math.round(pageX),
            trackX: Math.round(trackPageXRef.current),
            trackW: Math.round(w),
            canSeek,
          },
          { force: true }
        );
        onSeekRef.current(sec, true);
        setScrubbing(false);
        scrubbingSV.value = 0;
        setScrubSeconds(null);
        scrubDebugEndSession("timeline-tap");
      });
    },
    [
      canSeek,
      max,
      scrubSecSV,
      scrubbingSV,
      trackPageXSV,
      trackWidthSV,
    ]
  );

  const scrubGesture = useMemo(() => {
    if (!canSeek) {
      return Gesture.Pan().enabled(false);
    }
    const tap = Gesture.Tap()
      .maxDuration(400)
      .onEnd((e, success) => {
        if (success) runOnJS(tapSeekAt)(e.absoluteX);
      });
    const pan = Gesture.Pan()
      .enabled(true)
      .minDistance(2)
      .hitSlop({ top: 16, bottom: 16 })
      .failOffsetY([-28, 28])
      .onStart((e) => {
        runOnJS(beginScrub)(e.absoluteX);
      })
      .onUpdate((e) => {
        "worklet";
        const w = trackWidthSV.value || 1;
        const m = maxSV.value;
        const sec = Math.max(
          0,
          Math.min(m, ((e.absoluteX - trackPageXSV.value) / w) * m)
        );
        scrubSecSV.value = sec;
        scrubbingSV.value = 1;
        // Touch samples arrive at 60-120Hz; the JS thread only needs ~60 seeks/s.
        const now = Date.now();
        if (now - lastPublishAtSV.value < 16) return;
        lastPublishAtSV.value = now;
        runOnJS(publishSeek)(sec, false);
      })
      .onEnd((e) => {
        runOnJS(endScrub)(e.absoluteX);
      })
      .onFinalize((_e, success) => {
        if (!success) runOnJS(cancelScrub)();
      });
    return Gesture.Exclusive(pan, tap);
  }, [
    beginScrub,
    canSeek,
    cancelScrub,
    endScrub,
    lastPublishAtSV,
    maxSV,
    publishSeek,
    scrubSecSV,
    scrubbingSV,
    tapSeekAt,
    trackPageXSV,
    trackWidthSV,
  ]);

  const thumbStyle = useAnimatedStyle(() => {
    const w = trackWidthSV.value;
    const thumb = thumbSizeSV.value;
    const ratio = Math.min(Math.max(scrubSecSV.value / maxSV.value, 0), 1);
    const left = Math.max(
      0,
      Math.min(Math.max(w - thumb, 0), ratio * w - thumb / 2)
    );
    return {
      left,
      transform: [{ scale: scrubbingSV.value > 0.5 ? 1.12 : 1 }],
    };
  });

  const fillStyle = useAnimatedStyle(() => {
    const ratio = Math.min(Math.max(scrubSecSV.value / maxSV.value, 0), 1);
    return { width: ratio * trackWidthSV.value };
  });

  const isInline = variant === "inline";
  const useOrangeFill = webDock || light;

  const timeLabel = (muted: boolean, value: number) => (
    <Text
      style={[
        styles.timeText,
        muted && styles.timeMuted,
        (size === "compact" || size === "slim") && styles.timeTextCompact,
        webDock && styles.timeTextWeb,
        muted && webDock && styles.timeMutedWeb,
        light && !webDock && styles.timeTextLight,
        muted && light && !webDock && styles.timeMutedLight,
      ]}
      accessibilityElementsHidden
    >
      {formatTime(value)}
    </Text>
  );

  const scrubTrack = (
    <GestureDetector gesture={scrubGesture}>
      <View
        ref={trackRef}
        onLayout={(e: LayoutChangeEvent) => {
          const w = e.nativeEvent.layout.width;
          trackWidthRef.current = w;
          trackWidthSV.value = w;
          setTrackWidthPx((prev) => (prev === w ? prev : w));
          measureTrack();
        }}
        style={[
          styles.trackRow,
          {
            height: metrics.trackRowHeight,
            minHeight: size === "slim" ? 18 : 44,
          },
          flankingTimes && styles.trackRowFlex,
        ]}
        accessibilityRole="adjustable"
        accessibilityLabel="Clip timeline"
        accessibilityValue={{
          min: 0,
          max: Math.round(max),
          now: Math.round(labelSec),
        }}
      >
        <View style={[styles.trackLane, { height: metrics.trackRowHeight }]}>
          <View style={styles.trackCenter}>
            <View
              style={[
                styles.track,
                { height: metrics.trackHeight },
                light && !webDock && styles.trackLight,
                webDock && styles.trackWeb,
              ]}
            >
              {bufferedFraction != null && bufferedFraction > 0 ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.bufferFill,
                    {
                      width: `${Math.min(1, Math.max(0, bufferedFraction)) * 100}%`,
                    },
                    light && !webDock && styles.bufferFillLight,
                    webDock && styles.bufferFillWeb,
                  ]}
                />
              ) : null}
              <Animated.View
                style={[
                  styles.fill,
                  useOrangeFill && styles.fillLight,
                  fillStyle,
                ]}
              />
            </View>
          </View>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                width: metrics.thumbSize,
                height: metrics.thumbSize,
                borderRadius: metrics.thumbSize / 2,
                top: metrics.trackRowHeight / 2,
                marginTop: -metrics.thumbSize / 2,
                borderColor: useOrangeFill
                  ? meetingTheme.clipAccent
                  : meetingTheme.navy,
                borderWidth: webDock ? 1.5 : 2,
              },
              thumbStyle,
            ]}
          />
        </View>
      </View>
    </GestureDetector>
  );

  return (
    <View
      style={[
        styles.bar,
        !isInline && { bottom: bottomOffset },
        isInline && styles.barInline,
        readOnly && styles.barReadOnly,
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.timelineCard,
          (size === "compact" || size === "slim") && styles.timelineCardCompact,
          size === "slim" && styles.timelineCardSlim,
          isInline && styles.timelineCardInline,
          webDock && styles.timelineCardWeb,
          light && !webDock && styles.timelineCardLight,
          scrubbing && !webDock && styles.timelineCardScrubbing,
        ]}
      >
        {showPlay ? (
          <Pressable
            style={({ pressed }) => [
              styles.playBtn,
              webDock && styles.playBtnWeb,
              {
                width: metrics.playBtnSize,
                height: metrics.playBtnSize,
                borderRadius: metrics.playBtnSize / 2,
              },
              disabled && styles.btnDisabled,
              pressed && !disabled && styles.playBtnPressed,
            ]}
            onPress={onTogglePlay}
            disabled={disabled}
            accessibilityLabel={
              isPlaying ? "Pause clip" : atClipEnd ? "Replay clip" : "Play clip"
            }
            accessibilityRole="button"
          >
            <Icon
              name={isPlaying ? "pause" : atClipEnd ? "refresh" : "play"}
              size={metrics.playIconSize}
              color={webDock ? meetingTheme.white : meetingTheme.onPrimary}
              strokeWidth={2.2}
              style={!isPlaying && !atClipEnd ? styles.playIconOffset : undefined}
            />
          </Pressable>
        ) : null}

        <View style={styles.timelineCol}>
          {flankingTimes && showTimes ? (
            <View style={styles.scrubWrap}>
              {timeLabel(false, labelSec)}
              {scrubTrack}
              {timeLabel(true, max)}
            </View>
          ) : (
            <>
              {scrubTrack}
              {showTimes ? (
                <View style={styles.timeRow}>
                  {timeLabel(false, labelSec)}
                  {timeLabel(true, max)}
                </View>
              ) : null}
            </>
          )}
        </View>

        {showExpand && onToggleExpand && !readOnly ? (
          <Pressable
            style={({ pressed }) => [
              styles.expandBtn,
              webDock && styles.expandBtnWeb,
              isExpanded && styles.expandBtnActive,
              (size === "compact" || size === "slim") && styles.expandBtnCompact,
              pressed && { opacity: 0.85 },
            ]}
            onPress={onToggleExpand}
            accessibilityLabel={isExpanded ? "Exit expanded clip" : "Expand clip"}
          >
            <Icon
              name={isExpanded ? "contract-outline" : "expand-outline"}
              size={size === "slim" ? 14 : size === "compact" ? 16 : 18}
              color={
                isExpanded
                  ? meetingTheme.onPrimary
                  : webDock
                    ? meetingTheme.white
                    : meetingTheme.text
              }
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 10,
    right: 10,
    zIndex: 24,
  },
  barInline: {
    position: "relative",
    left: 0,
    right: 0,
    bottom: 0,
    marginTop: 0,
    paddingHorizontal: 0,
    alignSelf: "stretch",
  },
  barReadOnly: {
    opacity: 0.85,
  },
  timelineCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: meetingTheme.surfaceElevated,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: meetingTheme.border,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  timelineCardInline: {
    backgroundColor: meetingTheme.clipTimelineInlineBg,
    borderColor: meetingTheme.clipTimelineInlineBorder,
    shadowOpacity: 0,
    elevation: 0,
    marginHorizontal: 4,
    borderRadius: 12,
  },
  /** Web `.meeting-clip-pane-controls` parity. */
  timelineCardWeb: {
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderRadius: 0,
    marginHorizontal: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 8,
    shadowOpacity: 0,
    elevation: 0,
  },
  timelineCardLight: {
    backgroundColor: meetingTheme.clipTimelineLightBg,
    borderColor: meetingTheme.clipTimelineLightBorder,
  },
  timelineCardScrubbing: {
    borderColor: meetingTheme.navy,
  },
  timelineCardCompact: {
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  timelineCardSlim: {
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  playBtn: {
    backgroundColor: meetingTheme.navy,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  playBtnWeb: {
    backgroundColor: meetingTheme.toolbarBg,
  },
  playBtnPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  playIconOffset: {
    marginLeft: 2,
  },
  btnDisabled: { opacity: 0.4 },
  timelineCol: { flex: 1, minWidth: 0 },
  scrubWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 18,
  },
  trackRow: {
    width: "100%",
    justifyContent: "center",
  },
  trackRowFlex: {
    flex: 1,
    minWidth: 48,
    width: undefined,
  },
  trackLane: {
    width: "100%",
    position: "relative",
    justifyContent: "center",
  },
  trackCenter: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
  },
  track: {
    width: "100%",
    borderRadius: 3,
    backgroundColor: meetingTheme.trackBg,
    overflow: "hidden",
  },
  trackWeb: {
    backgroundColor: "rgba(255, 255, 255, 0.22)",
    borderRadius: 2,
  },
  trackLight: {
    backgroundColor: meetingTheme.trackBgLight,
  },
  bufferFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(255,255,255,0.28)",
    borderRadius: 3,
  },
  bufferFillWeb: {
    backgroundColor: "rgba(255,255,255,0.35)",
    borderRadius: 2,
  },
  bufferFillLight: {
    backgroundColor: "rgba(15,23,42,0.22)",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: meetingTheme.navy,
    borderRadius: 3,
  },
  fillLight: {
    backgroundColor: meetingTheme.clipAccent,
  },
  thumb: {
    position: "absolute",
    backgroundColor: meetingTheme.white,
    borderWidth: 2,
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.2,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  timeText: {
    color: meetingTheme.text,
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  timeMuted: {
    color: meetingTheme.textMuted,
    fontSize: 10,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  timeTextCompact: {
    fontSize: 9,
  },
  timeTextWeb: {
    color: "rgba(255, 255, 255, 0.92)",
    fontSize: 10,
    fontWeight: "600",
    minWidth: 28,
  },
  timeMutedWeb: {
    color: "rgba(255, 255, 255, 0.55)",
    fontSize: 10,
    fontWeight: "600",
    minWidth: 28,
  },
  timeTextLight: {
    color: meetingTheme.clipTimeLight,
  },
  timeMutedLight: {
    color: meetingTheme.clipTimeMutedLight,
  },
  expandBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: meetingTheme.expandBtnBg,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  expandBtnWeb: {
    backgroundColor: meetingTheme.pillBgCollapsed,
  },
  expandBtnActive: {
    backgroundColor: meetingTheme.navy,
  },
  expandBtnCompact: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
});
