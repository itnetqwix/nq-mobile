import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { meetingTheme } from "../meetingTheme";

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

function getControlMetrics(size: "default" | "compact" | "slim"): ControlMetrics {
  if (size === "slim") {
    return {
      trackHeight: 3,
      trackRowHeight: 24,
      thumbSize: 12,
      playBtnSize: 26,
      playIconSize: 12,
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
  /** When false, timeline is display-only (locked dual-clip playback). */
  seekEnabled?: boolean;
  bottomOffset?: number;
  /** `inline` anchors to parent pane; `floating` uses absolute bottom on meeting surface. */
  variant?: "floating" | "inline";
  /** Per-pane expand (dual-clip mode). */
  showExpand?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  /** Smaller play button, track, and labels for shared dual-clip bar. */
  size?: "default" | "compact" | "slim";
  /** Hide elapsed/total labels (inline dual-clip panes). */
  hideTimeLabels?: boolean;
  /** Higher-contrast timeline when sitting on a white clip stage. */
  onLightBackground?: boolean;
};

/** Trainer-only clip timeline (play/pause + scrub). Trainee follows via socket. */
export function ClipPlaybackControls({
  isPlaying,
  progressSeconds,
  durationSeconds,
  onTogglePlay,
  onSeek,
  disabled,
  seekEnabled = true,
  bottomOffset = 108,
  variant = "floating",
  showExpand,
  isExpanded,
  onToggleExpand,
  size = "default",
  hideTimeLabels = false,
  onLightBackground = false,
}: Props) {
  const metrics = useMemo(() => getControlMetrics(size), [size]);
  const light = onLightBackground;
  const trackWidthRef = useRef(1);
  const trackPageXRef = useRef(0);
  const trackRef = useRef<View>(null);
  const [trackWidthPx, setTrackWidthPx] = useState(1);
  const [scrubbing, setScrubbing] = useState(false);
  /** Optimistic thumb while dragging — avoids jumps from async player timeUpdate. */
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const max = Math.max(durationSeconds, 0.01);
  const value = Math.min(Math.max(scrubSeconds ?? progressSeconds, 0), max);
  const ratio = value / max;

  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (Number.isFinite(x)) trackPageXRef.current = x;
      if (width > 0) {
        trackWidthRef.current = width;
        setTrackWidthPx(width);
      }
    });
  }, []);

  const seekFromPageX = useCallback(
    (pageX: number, commit: boolean) => {
      const w = trackWidthRef.current || 1;
      const x = pageX - trackPageXRef.current;
      const sec = Math.max(0, Math.min(max, (x / w) * max));
      setScrubSeconds(sec);
      onSeek(sec, commit);
    },
    [max, onSeek]
  );

  const pendingScrubPageXRef = useRef<number | null>(null);
  const scrubEmitRafRef = useRef<number | null>(null);

  const queueScrubFromPageX = useCallback(
    (pageX: number, commit: boolean) => {
      if (commit) {
        if (scrubEmitRafRef.current != null) {
          cancelAnimationFrame(scrubEmitRafRef.current);
          scrubEmitRafRef.current = null;
        }
        pendingScrubPageXRef.current = null;
        seekFromPageX(pageX, true);
        return;
      }
      // Thumb updates every move; seek emits coalesce to display refresh (~60fps).
      const w = trackWidthRef.current || 1;
      const x = pageX - trackPageXRef.current;
      const sec = Math.max(0, Math.min(max, (x / w) * max));
      setScrubSeconds(sec);
      pendingScrubPageXRef.current = pageX;
      if (scrubEmitRafRef.current != null) return;
      scrubEmitRafRef.current = requestAnimationFrame(() => {
        scrubEmitRafRef.current = null;
        const next = pendingScrubPageXRef.current;
        if (next != null) seekFromPageX(next, false);
      });
    },
    [max, seekFromPageX]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled && seekEnabled,
        onMoveShouldSetPanResponder: () => !disabled && seekEnabled,
        onPanResponderGrant: (evt) => {
          measureTrack();
          setScrubbing(true);
          queueScrubFromPageX(evt.nativeEvent.pageX, false);
        },
        onPanResponderMove: (evt) => queueScrubFromPageX(evt.nativeEvent.pageX, false),
        onPanResponderRelease: (evt) => {
          queueScrubFromPageX(evt.nativeEvent.pageX, true);
          setScrubbing(false);
          setScrubSeconds(null);
        },
        onPanResponderTerminate: (evt) => {
          queueScrubFromPageX(evt.nativeEvent.pageX, true);
          setScrubbing(false);
          setScrubSeconds(null);
        },
      }),
    [disabled, measureTrack, queueScrubFromPageX, seekEnabled]
  );

  const thumbLeft = Math.max(
    0,
    Math.min(
      Math.max(trackWidthPx - metrics.thumbSize, 0),
      ratio * trackWidthPx - metrics.thumbSize / 2
    )
  );
  const isInline = variant === "inline";

  return (
    <View
      style={[
        styles.bar,
        !isInline && { bottom: bottomOffset },
        isInline && styles.barInline,
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.timelineCard,
          (size === "compact" || size === "slim") && styles.timelineCardCompact,
          size === "slim" && styles.timelineCardSlim,
          isInline && styles.timelineCardInline,
          light && styles.timelineCardLight,
          scrubbing && styles.timelineCardScrubbing,
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.playBtn,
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
          accessibilityLabel={isPlaying ? "Pause clip" : "Play clip"}
          accessibilityRole="button"
        >
          <Ionicons
            name={isPlaying ? "pause" : "play"}
            size={metrics.playIconSize}
            color={meetingTheme.onPrimary}
            style={!isPlaying ? styles.playIconOffset : undefined}
          />
        </Pressable>

        <View style={styles.timelineCol}>
          <View
            ref={trackRef}
            onLayout={(e: LayoutChangeEvent) => {
              const w = e.nativeEvent.layout.width;
              trackWidthRef.current = w;
              setTrackWidthPx(w);
              measureTrack();
            }}
            {...panResponder.panHandlers}
            style={[
              styles.trackRow,
              {
                height: metrics.trackRowHeight,
                minHeight: size === "slim" ? 28 : 44,
              },
            ]}
            accessibilityRole="adjustable"
            accessibilityLabel="Clip timeline"
            accessibilityValue={{
              min: 0,
              max: Math.round(max),
              now: Math.round(value),
            }}
          >
            <View style={[styles.trackLane, { height: metrics.trackRowHeight }]}>
              <View style={styles.trackCenter}>
                <View
                  style={[
                    styles.track,
                    { height: metrics.trackHeight },
                    light && styles.trackLight,
                  ]}
                >
                  <View
                    style={[
                      styles.fill,
                      light && styles.fillLight,
                      { width: `${ratio * 100}%` },
                    ]}
                  />
                </View>
              </View>
              <View
                pointerEvents="none"
                style={[
                  styles.thumb,
                  scrubbing && styles.thumbActive,
                  {
                    width: metrics.thumbSize,
                    height: metrics.thumbSize,
                    borderRadius: metrics.thumbSize / 2,
                    left: thumbLeft,
                    top: metrics.trackRowHeight / 2,
                    marginTop: -metrics.thumbSize / 2,
                    borderColor: light ? meetingTheme.clipAccent : meetingTheme.navy,
                  },
                ]}
              />
            </View>
          </View>
          {!hideTimeLabels ? (
            <View style={styles.timeRow}>
              <Text
                style={[
                  styles.timeText,
                  (size === "compact" || size === "slim") && styles.timeTextCompact,
                  light && styles.timeTextLight,
                ]}
              >
                {formatTime(value)}
              </Text>
              <Text
                style={[
                  styles.timeMuted,
                  (size === "compact" || size === "slim") && styles.timeTextCompact,
                  light && styles.timeMutedLight,
                ]}
              >
                {formatTime(max)}
              </Text>
            </View>
          ) : null}
        </View>

        {showExpand && onToggleExpand ? (
          <Pressable
            style={({ pressed }) => [
              styles.expandBtn,
              isExpanded && styles.expandBtnActive,
              (size === "compact" || size === "slim") && styles.expandBtnCompact,
              pressed && { opacity: 0.85 },
            ]}
            onPress={onToggleExpand}
            accessibilityLabel={isExpanded ? "Exit expanded clip" : "Expand clip"}
          >
            <Ionicons
              name={isExpanded ? "contract-outline" : "expand-outline"}
              size={size === "slim" ? 14 : size === "compact" ? 16 : 18}
              color={isExpanded ? meetingTheme.onPrimary : meetingTheme.text}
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
  playBtnPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  playIconOffset: {
    marginLeft: 2,
  },
  btnDisabled: { opacity: 0.4 },
  timelineCol: { flex: 1, minWidth: 0 },
  trackRow: {
    width: "100%",
    justifyContent: "center",
  },
  trackLane: {
    width: "100%",
    position: "relative",
    justifyContent: "center",
  },
  trackCenter: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
  },
  track: {
    width: "100%",
    borderRadius: 3,
    backgroundColor: meetingTheme.trackBg,
    overflow: "hidden",
  },
  trackLight: {
    backgroundColor: meetingTheme.trackBgLight,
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
  thumbActive: {
    transform: [{ scale: 1.12 }],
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
  expandBtnActive: {
    backgroundColor: meetingTheme.navy,
  },
  expandBtnCompact: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
});
