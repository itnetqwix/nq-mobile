import React, { useCallback, useMemo, useRef } from "react";
import { VIDEO_SEEK_THROTTLE_MS } from "../../lib/timing/constants";
import { throttle } from "../../lib/timing/debounce";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { immersiveMediaColors, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";

/** Post-session viewer speed cycle — 0.5x through 2x. */
export const VIEWER_PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;
export type ViewerPlaybackRate = (typeof VIEWER_PLAYBACK_RATES)[number];

export function nextViewerPlaybackRate(current: unknown): ViewerPlaybackRate {
  const cur = typeof current === "number" ? current : Number(current);
  const idx = VIEWER_PLAYBACK_RATES.findIndex((r) => Math.abs(r - cur) < 0.01);
  const nextIdx = idx < 0 ? 1 : (idx + 1) % VIEWER_PLAYBACK_RATES.length;
  return VIEWER_PLAYBACK_RATES[nextIdx]!;
}

type Props = {
  isPlaying: boolean;
  progressSeconds: number;
  durationSeconds: number;
  /** Furthest buffered position, seconds — expo-video `player.bufferedPosition`. */
  bufferedSeconds?: number;
  isBuffering?: boolean;
  onTogglePlay: () => void;
  /**
   * Seek callback. `commit` is false while dragging, true on release.
   * Callers that ignore the second arg still work.
   */
  onSeek?: (seconds: number, commit?: boolean) => void;
  /** Current playback speed; omit the button entirely if not provided. */
  playbackRate?: number;
  onCyclePlaybackRate?: () => void;
  /** Landscape/fullscreen toggle; omit the button entirely if not provided. */
  isLandscape?: boolean;
  onToggleLandscape?: () => void;
  /** Overlay on video (default) or docked bar below the frame. */
  variant?: "overlay" | "dock";
  size?: "default" | "large";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function NetQwixVideoControls({
  isPlaying,
  progressSeconds,
  durationSeconds,
  bufferedSeconds = 0,
  isBuffering = false,
  onTogglePlay,
  onSeek,
  playbackRate,
  onCyclePlaybackRate,
  isLandscape = false,
  onToggleLandscape,
  variant = "overlay",
  size = "default",
  disabled = false,
  style,
}: Props) {
  const styles = useStyles();
  const trackW = useRef(1);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;

  const throttledSeek = useMemo(
    () =>
      throttle((seconds: number) => {
        onSeekRef.current?.(seconds, false);
      }, VIDEO_SEEK_THROTTLE_MS),
    []
  );

  const large = size === "large";
  const docked = variant === "dock";
  const safeDuration = Number.isFinite(durationSeconds) ? durationSeconds : 0;
  const max = Math.max(safeDuration, 0.01);
  const value = Math.max(0, Math.min(progressSeconds, max));
  const ratio = value / max;
  const bufferedRatio = Math.max(0, Math.min(bufferedSeconds, max)) / max;
  const canSeek = !!onSeek && safeDuration > 0 && !disabled;

  const seekFromX = useCallback(
    (locationX: number, commit = false) => {
      if (!canSeek) return;
      const next = (locationX / trackW.current) * max;
      const clamped = Math.max(0, Math.min(max, next));
      if (commit) {
        throttledSeek.cancel();
        onSeekRef.current?.(clamped, true);
      } else {
        throttledSeek(clamped);
      }
    },
    [canSeek, max, throttledSeek]
  );

  const seekFromEvent = useCallback(
    (e: GestureResponderEvent, commit = false) => {
      seekFromX(e.nativeEvent.locationX, commit);
    },
    [seekFromX]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canSeek,
        onMoveShouldSetPanResponder: () => canSeek,
        onPanResponderGrant: (evt) => seekFromX(evt.nativeEvent.locationX, false),
        onPanResponderMove: (evt) => seekFromX(evt.nativeEvent.locationX, false),
        onPanResponderRelease: (evt) => seekFromX(evt.nativeEvent.locationX, true),
        onPanResponderTerminate: (evt) => seekFromX(evt.nativeEvent.locationX, true),
      }),
    [canSeek, seekFromX]
  );

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    trackW.current = e.nativeEvent.layout.width || 1;
  }, []);

  return (
    <View
      style={[
        docked ? styles.dockBar : styles.overlayBar,
        large && (docked ? styles.dockBarLarge : styles.overlayBarLarge),
        style,
      ]}
      pointerEvents="box-none"
    >
      {!docked ? <View style={styles.scrim} pointerEvents="none" /> : null}

      <Pressable
        onPress={onTogglePlay}
        style={({ pressed }) => [
          styles.playBtn,
          large && styles.playBtnLarge,
          pressed && !disabled && styles.playBtnPressed,
          disabled && styles.disabled,
        ]}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? "Pause" : "Play"}
      >
        <Icon
          name={isPlaying ? "pause" : "play"}
          size={large ? 26 : 22}
          color={immersiveMediaColors.brandTextOn}
          style={!isPlaying ? styles.playIconOffset : undefined}
        />
      </Pressable>

      <View style={styles.trackCol}>
        <View
          {...(canSeek ? panResponder.panHandlers : {})}
          onLayout={onTrackLayout}
          style={[styles.trackHit, large && styles.trackHitLarge]}
        >
            <Pressable
              onPress={(e) => seekFromEvent(e, true)}
              disabled={!canSeek}
              style={styles.trackPress}
              accessibilityRole="adjustable"
              accessibilityLabel="Seek"
            >
            <View style={[styles.track, large && styles.trackLarge]}>
              <View style={[styles.bufferedFill, { width: `${bufferedRatio * 100}%` }]} />
              <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
              {canSeek ? (
                <View
                  style={[
                    styles.thumb,
                    large && styles.thumbLarge,
                    { left: `${ratio * 100}%` },
                  ]}
                />
              ) : null}
              {isBuffering ? (
                <View style={styles.bufferWrap}>
                  <View style={styles.bufferDot} />
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>
        <View style={styles.times}>
          <Text style={[styles.time, large && styles.timeLarge]}>
            {formatTime(progressSeconds)}
          </Text>
          <Text style={[styles.time, large && styles.timeLarge]}>
            {formatTime(durationSeconds)}
          </Text>
        </View>
      </View>

      {onCyclePlaybackRate ? (
        <Pressable
          onPress={onCyclePlaybackRate}
          style={({ pressed }) => [
            styles.speedBtn,
            large && styles.speedBtnLarge,
            pressed && !disabled && styles.playBtnPressed,
            disabled && styles.disabled,
          ]}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${playbackRate ?? 1}x`}
        >
          <Text style={[styles.speedText, large && styles.speedTextLarge]}>
            {playbackRate === 1 ? "1x" : `${playbackRate ?? 1}x`}
          </Text>
        </Pressable>
      ) : null}

      {onToggleLandscape ? (
        <Pressable
          onPress={onToggleLandscape}
          style={({ pressed }) => [
            styles.playBtn,
            styles.landscapeBtn,
            large && styles.playBtnLarge,
            pressed && !disabled && styles.playBtnPressed,
            disabled && styles.disabled,
          ]}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={isLandscape ? "Exit fullscreen" : "Fullscreen"}
        >
          <Icon
            name={isLandscape ? "contract-outline" : "expand-outline"}
            size={large ? 22 : 18}
            color={immersiveMediaColors.brandTextOn}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      overlayBar: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 12,
        paddingBottom: 12,
        paddingTop: 24,
        gap: 10,
      },
      overlayBarLarge: {
        paddingHorizontal: 16,
        paddingBottom: 18,
        paddingTop: 40,
        gap: 12,
      },
      dockBar: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 12,
        backgroundColor: immersiveMediaColors.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: "rgba(255,255,255,0.08)",
      },
      dockBarLarge: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 14,
      },
      scrim: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.52)",
      },
      playBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: "rgba(0,0,128,0.92)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.22)",
        alignItems: "center",
        justifyContent: "center",
      },
      playBtnLarge: {
        width: 52,
        height: 52,
        borderRadius: 26,
      },
      playBtnPressed: { opacity: 0.88, transform: [{ scale: 0.96 }] },
      playIconOffset: { marginLeft: 2 },
      disabled: { opacity: 0.45 },
      trackCol: { flex: 1, gap: 4, justifyContent: "center" },
      trackHit: { paddingVertical: 8 },
      trackHitLarge: { paddingVertical: 12 },
      trackPress: { width: "100%" },
      track: {
        height: 5,
        borderRadius: 3,
        backgroundColor: "rgba(255,255,255,0.28)",
        overflow: "visible",
        justifyContent: "center",
      },
      trackLarge: { height: 6, borderRadius: 3 },
      bufferedFill: {
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        backgroundColor: "rgba(255,255,255,0.42)",
        borderRadius: 3,
      },
      fill: {
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        backgroundColor: immersiveMediaColors.brandTextOn,
        borderRadius: 3,
      },
      thumb: {
        position: "absolute",
        width: 14,
        height: 14,
        borderRadius: 7,
        marginLeft: -7,
        top: -4.5,
        backgroundColor: immersiveMediaColors.brandTextOn,
        borderWidth: 2,
        borderColor: "rgba(0,0,128,0.85)",
        shadowColor: immersiveMediaColors.overlayVideo,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.35,
        shadowRadius: 2,
        elevation: 3,
      },
      thumbLarge: {
        width: 16,
        height: 16,
        borderRadius: 8,
        marginLeft: -8,
        top: -5,
      },
      bufferWrap: {
        position: "absolute",
        right: 0,
        top: -2,
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: "rgba(255,255,255,0.85)",
        opacity: 0.9,
      },
      bufferDot: {
        flex: 1,
        borderRadius: 4,
        backgroundColor: immersiveMediaColors.brandTextOn,
      },
      times: {
        flexDirection: "row",
        justifyContent: "space-between",
      },
      time: {
        color: "rgba(255,255,255,0.88)",
        fontSize: 11,
        fontWeight: "600",
        fontVariant: ["tabular-nums"],
      },
      timeLarge: { fontSize: 12 },
      speedBtn: {
        minWidth: 36,
        height: 32,
        paddingHorizontal: 8,
        borderRadius: 16,
        backgroundColor: "rgba(0,0,128,0.92)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.22)",
        alignItems: "center",
        justifyContent: "center",
      },
      speedBtnLarge: { height: 36, minWidth: 42, paddingHorizontal: 10 },
      speedText: {
        color: immersiveMediaColors.brandTextOn,
        fontSize: 12,
        fontWeight: "700",
      },
      speedTextLarge: { fontSize: 13 },
      landscapeBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
      },
    })
  );
}
