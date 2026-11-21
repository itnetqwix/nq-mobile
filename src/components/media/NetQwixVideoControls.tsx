import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VIDEO_SEEK_THROTTLE_MS } from "../../lib/timing/constants";
import { throttle } from "../../lib/timing/debounce";
import { haptics } from "../../lib/haptics";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

/** Double-tap on the left/right side of the video jumps this many seconds. */
export const DOUBLE_TAP_SEEK_SECONDS = 5;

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
  /** Mute toggle; omit the button entirely if not provided. */
  isMuted?: boolean;
  onToggleMute?: () => void;
  /** Overlay on video (default) or docked bar below the frame. */
  variant?: "overlay" | "dock";
  size?: "default" | "large";
  disabled?: boolean;
  /** Overlay only: fades the whole chrome in/out (parent auto-hides while playing). */
  visible?: boolean;
  /** Called on any control interaction so the parent can restart its auto-hide timer. */
  onInteract?: () => void;
  /** True while the finger is on the timeline, so a parent pager can stop swiping pages. */
  onScrubbingChange?: (scrubbing: boolean) => void;
  style?: StyleProp<ViewStyle>;
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ss = s.toString().padStart(2, "0");
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * NetQwix player chrome (modelled on Dice UI's media player): centre transport with ±10s skips,
 * buffered seek slider with a scrub-time bubble, time readout, mute / speed / fullscreen.
 */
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
  isMuted = false,
  onToggleMute,
  variant = "overlay",
  size = "default",
  disabled = false,
  visible = true,
  onInteract,
  onScrubbingChange,
  style,
}: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const trackW = useRef(1);
  const trackLeft = useRef(0);
  const trackRef = useRef<ViewInstance>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onInteractRef = useRef(onInteract);
  onInteractRef.current = onInteract;
  const onScrubbingRef = useRef(onScrubbingChange);
  onScrubbingRef.current = onScrubbingChange;
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const fade = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(fade, {
      toValue: visible ? 1 : 0,
      duration: visible ? 160 : 260,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [visible, fade]);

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
  const shown = scrubSeconds ?? progressSeconds;
  const value = Math.max(0, Math.min(shown, max));
  const ratio = value / max;
  const bufferedRatio = Math.max(0, Math.min(bufferedSeconds, max)) / max;
  const canSeek = !!onSeek && safeDuration > 0 && !disabled;
  const dragging = scrubSeconds != null;

  const secondsAtX = useCallback(
    (x: number) => Math.max(0, Math.min(max, (x / trackW.current) * max)),
    [max]
  );

  const seekFromX = useCallback(
    (x: number, commit: boolean) => {
      if (!canSeek) return;
      const clamped = secondsAtX(x);
      onInteractRef.current?.();
      if (commit) {
        throttledSeek.cancel();
        setScrubSeconds(null);
        onSeekRef.current?.(clamped, true);
      } else {
        setScrubSeconds(clamped);
        throttledSeek(clamped);
      }
    },
    [canSeek, secondsAtX, throttledSeek]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canSeek,
        onMoveShouldSetPanResponder: () => canSeek,
        onPanResponderTerminationRequest: () => false,
        // pageX minus the track's window offset: `locationX` is relative to whichever child was
        // touched (thumb / fill), which made the scrubber jump while dragging.
        onPanResponderGrant: (evt) => {
          haptics.select();
          onScrubbingRef.current?.(true);
          const pageX = evt.nativeEvent.pageX;
          trackRef.current?.measureInWindow((x, _y, w) => {
            trackLeft.current = x;
            if (w > 0) trackW.current = w;
            seekFromX(pageX - x, false);
          });
        },
        onPanResponderMove: (evt) => seekFromX(evt.nativeEvent.pageX - trackLeft.current, false),
        onPanResponderRelease: (evt) => {
          seekFromX(evt.nativeEvent.pageX - trackLeft.current, true);
          onScrubbingRef.current?.(false);
        },
        onPanResponderTerminate: (evt) => {
          seekFromX(evt.nativeEvent.pageX - trackLeft.current, true);
          onScrubbingRef.current?.(false);
        },
      }),
    [canSeek, seekFromX]
  );

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    trackW.current = e.nativeEvent.layout.width || 1;
  }, []);

  const press = (fn?: () => void) => () => {
    haptics.press();
    onInteractRef.current?.();
    fn?.();
  };

  const iconSize = large ? 26 : 22;
  const white = immersiveMediaColors.brandTextOn;

  const slider = (
    <View style={styles.sliderWrap}>
      {dragging ? (
        <View
          pointerEvents="none"
          style={[
            styles.bubble,
            { left: `${ratio * 100}%` },
          ]}
        >
          <Text style={styles.bubbleText}>{formatTime(value)}</Text>
        </View>
      ) : null}
      <View
        ref={trackRef}
        {...(canSeek ? panResponder.panHandlers : {})}
        onLayout={onTrackLayout}
        style={[styles.trackHit, large && styles.trackHitLarge]}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
        accessibilityValue={{ min: 0, max: Math.round(max), now: Math.round(value) }}
      >
        <View
          pointerEvents="none"
          style={[styles.track, large && styles.trackLarge, dragging && styles.trackActive]}
        >
          <View style={[styles.bufferedFill, { width: `${bufferedRatio * 100}%` }]} />
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
          {canSeek ? (
            <View
              style={[
                styles.thumb,
                large && styles.thumbLarge,
                dragging && styles.thumbActive,
                { left: `${ratio * 100}%` },
              ]}
            />
          ) : null}
        </View>
      </View>
    </View>
  );

  const speedBtn = onCyclePlaybackRate ? (
    <Pressable
      onPress={press(onCyclePlaybackRate)}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed, disabled && styles.disabled]}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Playback speed ${playbackRate ?? 1}x`}
    >
      <Text style={styles.pillText}>{`${playbackRate ?? 1}x`}</Text>
    </Pressable>
  ) : null;

  const muteBtn = onToggleMute ? (
    <Pressable
      onPress={press(onToggleMute)}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed, disabled && styles.disabled]}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={isMuted ? "Unmute" : "Mute"}
    >
      <Icon name={isMuted ? "volume-mute-outline" : "volume-high-outline"} size={19} color={white} />
    </Pressable>
  ) : null;

  const fullscreenBtn = onToggleLandscape ? (
    <Pressable
      onPress={press(onToggleLandscape)}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed, disabled && styles.disabled]}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={isLandscape ? "Exit fullscreen" : "Fullscreen"}
    >
      <Icon name={isLandscape ? "contract-outline" : "expand-outline"} size={19} color={white} />
    </Pressable>
  ) : null;

  const playBtn = (
    <Pressable
      onPress={press(onTogglePlay)}
      style={({ pressed }) => [
        styles.playBtn,
        docked && styles.playBtnDock,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={isPlaying ? "Pause" : "Play"}
    >
      <Icon
        name={isPlaying ? "pause" : "play"}
        size={20}
        color={white}
        style={!isPlaying ? styles.playIconOffset : undefined}
      />
    </Pressable>
  );

  if (docked) {
    return (
      <View style={[styles.dockBar, large && styles.dockBarLarge, style]}>
        {playBtn}
        <View style={styles.trackCol}>
          {slider}
          <View style={styles.times}>
            <Text style={styles.time}>{formatTime(shown)}</Text>
            <Text style={styles.time}>{formatTime(durationSeconds)}</Text>
          </View>
        </View>
        {speedBtn}
        {muteBtn}
        {fullscreenBtn}
      </View>
    );
  }

  return (
    <Animated.View
      style={[styles.overlay, { opacity: fade }, style]}
      pointerEvents={visible ? "box-none" : "none"}
    >
      <View style={styles.scrim} pointerEvents="none" />

      {isBuffering ? <View style={styles.bufferingDot} pointerEvents="none" /> : null}

      <View
        style={[
          styles.bottom,
          large && styles.bottomLarge,
          {
            // Curved iPhone corners / home indicator clip anything near the bottom edge and sides.
            paddingBottom: Math.max(large ? 18 : 12, insets.bottom + 6),
            paddingLeft: Math.max(large ? 18 : 16, insets.left + 8, insets.bottom > 0 ? 24 : 0),
            paddingRight: Math.max(large ? 18 : 16, insets.right + 8, insets.bottom > 0 ? 24 : 0),
          },
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.sliderRow}>
          {playBtn}
          <View style={styles.sliderFlex}>{slider}</View>
        </View>
        <View style={styles.bottomRow}>
          <Text style={[styles.time, large && styles.timeLarge]}>
            {formatTime(shown)}
            <Text style={styles.timeDim}>{`  /  ${formatTime(durationSeconds)}`}</Text>
          </Text>
          <View style={styles.actions}>
            {speedBtn}
            {muteBtn}
            {fullscreenBtn}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      overlay: { ...StyleSheet.absoluteFill },
      scrim: {
        ...StyleSheet.absoluteFill,
        backgroundColor: "rgba(0,0,0,0.38)",
      },
      bottom: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: 14,
        paddingBottom: 12,
        paddingTop: 8,
      },
      bottomLarge: { paddingHorizontal: 18, paddingBottom: 18 },
      bottomRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: 2,
      },
      actions: { flexDirection: "row", alignItems: "center", gap: 8 },
      playBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: "rgba(0,0,128,0.92)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.28)",
        alignItems: "center",
        justifyContent: "center",
      },
      playBtnDock: { width: 44, height: 44, borderRadius: 22 },
      sliderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
      sliderFlex: { flex: 1 },
      iconBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.32)",
      },
      pill: {
        minWidth: 44,
        height: 32,
        paddingHorizontal: 10,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.32)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.22)",
      },
      pillText: { color: immersiveMediaColors.brandTextOn, fontSize: 12, fontWeight: "700" },
      pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
      playIconOffset: { marginLeft: 3 },
      disabled: { opacity: 0.4 },
      bufferingDot: {
        position: "absolute",
        bottom: 90,
        alignSelf: "center",
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: "rgba(255,255,255,0.9)",
      },
      sliderWrap: { width: "100%" },
      trackHit: { paddingVertical: 10 },
      trackHitLarge: { paddingVertical: 14 },
      track: {
        height: 4,
        borderRadius: 2,
        backgroundColor: "rgba(255,255,255,0.28)",
        justifyContent: "center",
      },
      trackLarge: { height: 5 },
      trackActive: { height: 6 },
      bufferedFill: {
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        borderRadius: 3,
        backgroundColor: "rgba(255,255,255,0.4)",
      },
      fill: {
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        borderRadius: 3,
        backgroundColor: immersiveMediaColors.brandTextOn,
      },
      thumb: {
        position: "absolute",
        width: 14,
        height: 14,
        borderRadius: 7,
        marginLeft: -7,
        top: -5,
        backgroundColor: immersiveMediaColors.brandTextOn,
        borderWidth: 2,
        borderColor: "rgba(0,0,128,0.9)",
      },
      thumbLarge: { width: 16, height: 16, borderRadius: 8, marginLeft: -8, top: -5.5 },
      thumbActive: { transform: [{ scale: 1.35 }] },
      bubble: {
        position: "absolute",
        top: -30,
        minWidth: 46,
        marginLeft: -23,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        alignItems: "center",
        backgroundColor: "rgba(0,0,0,0.78)",
      },
      bubbleText: {
        color: immersiveMediaColors.brandTextOn,
        fontSize: 12,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
      },
      dockBar: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 10,
        backgroundColor: immersiveMediaColors.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: "rgba(255,255,255,0.08)",
      },
      dockBarLarge: { paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
      trackCol: { flex: 1, gap: 2, justifyContent: "center" },
      times: { flexDirection: "row", justifyContent: "space-between" },
      time: {
        color: immersiveMediaColors.brandTextOn,
        fontSize: 12,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
      },
      timeLarge: { fontSize: 13 },
      timeDim: { color: "rgba(255,255,255,0.65)", fontWeight: "500" },
    })
  );
}
