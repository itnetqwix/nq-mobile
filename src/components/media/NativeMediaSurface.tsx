import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Skeleton } from "../ui/Skeleton";
import { immersiveMediaColors } from "../../theme";
import { MediaLoadingOverlay } from "./MediaLoadingOverlay";
import {
  fillZoomFor,
  frameTransform,
  isPortraitPhone,
  MAX_VIDEO_ZOOM,
  segmentAt,
  type RecordingFraming,
} from "./videoZoom";
import { DOUBLE_TAP_SEEK_SECONDS, NetQwixVideoControls } from "./NetQwixVideoControls";

export const MEDIA_LOAD_TIMEOUT_MS = 25_000;
/** Player chrome fades this long after the last touch while video is playing. */
const CONTROLS_HIDE_MS = 3200;
/** Two taps within this window on the left/right side seek instead of toggling playback. */
const DOUBLE_TAP_MS = 280;
/** Bottom room kept for the control bar so the picture centres between the top bar and the timeline. */
const CONTROLS_RESERVE = 96;


/**
 * A native video player creates its AVURLAsset synchronously on the main thread (a remote URL can
 * block it for seconds: MOBILE-APPLICATION-9). Paged galleries render several items at once, so only
 * the visible page may own a player.
 */
export function shouldMountVideoPlayer(mode: "image" | "video", isActive: boolean): boolean {
  return mode === "video" && isActive;
}

export type NativeMediaSurfaceProps = {
  uri: string;
  mode: "image" | "video";
  width: number;
  height: number;
  /** When false, video pauses (e.g. off-screen gallery page). */
  isActive?: boolean;
  /** When true, video waits for user tap before playing (capture library viewer). */
  startPaused?: boolean;
  /**
   * `internal` — this component shows the branded loader.
   * `parent` — parent shows loader via `onLoadingChange` (no duplicate overlay).
   * `none` — no loading chrome.
   */
  loadingMode?: "internal" | "parent" | "none";
  onLoadingChange?: (loading: boolean) => void;
  /** OS stock controls (avoid in fullscreen viewers). */
  useNativeVideoControls?: boolean;
  /** NetQwix play bar when native controls are off. */
  showCustomControls?: boolean;
  onReady?: () => void;
  onError?: () => void;
  loadingOverlayVariant?: "branded" | "minimal";
  /** Playback speed passed straight to `player.playbackRate` (video mode only). */
  playbackRate?: number;
  /** Cycle-speed button in custom controls; omit to hide the button. */
  onCyclePlaybackRate?: () => void;
  /** Fullscreen/landscape button in custom controls; omit to hide the button. */
  isLandscape?: boolean;
  onToggleLandscape?: () => void;
  /** True while the finger is on the timeline (parents stop pager swipes meanwhile). */
  onScrubbingChange?: (scrubbing: boolean) => void;
  /** Fires when the control chrome shows/hides or playback toggles. */
  onChromeChange?: (state: { visible: boolean; playing: boolean }) => void;
  /** Fires when the picture is zoomed in (pinch / double-tap) or back to fit; parents stop swipes meanwhile. */
  onZoomChange?: (zoomed: boolean) => void;
  /** Lesson recordings: where the content sits over time, so a phone can follow it. */
  framing?: RecordingFraming | null;
  /** Follow `framing` (upright phones only) instead of showing the full picture. */
  autoFrame?: boolean;
  /** Double-tap in the middle asked to switch between auto-frame and full view. */
  onToggleAutoFrame?: () => void;
  /** True once the viewer has pinched/dragged over the auto-framing. */
  onManualZoomChange?: (manual: boolean) => void;
  /** Change to drop the viewer's manual zoom and go back to auto/full. */
  zoomResetKey?: number;
};

type NativeVideoPlayerProps = Omit<
  NativeMediaSurfaceProps,
  "mode" | "uri"
> & {
  uri: string;
};

/** Remounts when `uri` changes so expo-video always loads the active source. */
/** Unknown-length streams report Infinity/NaN; treat both as "no duration". */
const finiteDuration = (d: number | undefined | null) =>
  typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 0;

function NativeVideoPlayer({
  uri,
  width,
  height,
  isActive = true,
  startPaused = false,
  loadingMode = "internal",
  onLoadingChange,
  useNativeVideoControls = false,
  showCustomControls = true,
  onReady,
  onError,
  loadingOverlayVariant = "branded",
  playbackRate = 1,
  onCyclePlaybackRate,
  isLandscape = false,
  onToggleLandscape,
  onScrubbingChange,
  onChromeChange,
  onZoomChange,
  framing = null,
  autoFrame = false,
  onToggleAutoFrame,
  onManualZoomChange,
  zoomResetKey = 0,
}: NativeVideoPlayerProps) {
  const insets = useSafeAreaInsets();
  const lastTap = useRef<{ at: number; side: "left" | "right" | "center" } | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seekFlash, setSeekFlash] = useState<{ side: "left" | "right"; key: number } | null>(null);
  const readyOnce = useRef(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [videoInitialLoading, setVideoInitialLoading] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [userPaused, setUserPaused] = useState(startPaused);
  const [progressSeconds, setProgressSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [bufferedSeconds, setBufferedSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [chromeShown, setChromeShown] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
  });

  useEffect(() => {
    const rate = Number.isFinite(playbackRate) ? playbackRate : 1;
    try {
      if (Math.abs(player.playbackRate - rate) > 0.001) {
        player.playbackRate = rate;
      }
    } catch {
      /* ignore */
    }
  }, [player, playbackRate]);

  const showInternalOverlay =
    loadingMode === "internal" && videoInitialLoading;

  const publishLoading = useCallback(
    (loading: boolean) => {
      onLoadingChange?.(loading);
    },
    [onLoadingChange]
  );

  useEffect(() => {
    readyOnce.current = false;
    setVideoInitialLoading(true);
    setIsBuffering(false);
    setUserPaused(startPaused);
    setProgressSeconds(0);
    setDurationSeconds(0);
  }, [uri, startPaused]);

  useEffect(() => {
    // Re-publish when becoming active so a preloaded, already-ready player
    // clears the parent's overlay instead of leaving it stuck.
    if (loadingMode === "parent" && isActive) publishLoading(videoInitialLoading);
  }, [videoInitialLoading, loadingMode, publishLoading, isActive]);

  const finishInitialLoad = useCallback(() => {
    if (readyOnce.current) return;
    readyOnce.current = true;
    setVideoInitialLoading(false);
    if (isActive && !startPaused) {
      setUserPaused(false);
      try {
        player.play();
      } catch {
        /* ignore */
      }
    }
    onReady?.();
  }, [onReady, isActive, startPaused, player]);

  const failInitialLoad = useCallback(() => {
    readyOnce.current = true;
    setVideoInitialLoading(false);
    setIsBuffering(false);
    onErrorRef.current?.();
  }, []);

  useEffect(() => {
    if (!videoInitialLoading) return;
    const timer = setTimeout(failInitialLoad, MEDIA_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [failInitialLoad, uri, videoInitialLoading]);

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") {
      failInitialLoad();
      return;
    }
    if (status === "loading") {
      setIsBuffering(true);
      return;
    }
    if (status === "readyToPlay") {
      setIsBuffering(false);
      setDurationSeconds(finiteDuration(player.duration));
      finishInitialLoad();
    }
  });

  // statusChange won't fire if the source was already ready before the listener attached.
  useEffect(() => {
    if (player.status === "readyToPlay") {
      setDurationSeconds(finiteDuration(player.duration));
      finishInitialLoad();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, uri, startPaused]);

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    setProgressSeconds(currentTime || 0);
    if (finiteDuration(player.duration) > 0) {
      setDurationSeconds(player.duration);
    }
    const buffered = player.bufferedPosition;
    if (typeof buffered === "number" && buffered >= 0) {
      setBufferedSeconds(buffered);
    }
  });

  useEventListener(player, "playingChange", ({ isPlaying }) => {
    if (!readyOnce.current && isPlaying) finishInitialLoad();
  });

  useEffect(() => {
    const shouldPlay = isActive && !userPaused;
    try {
      if (shouldPlay) player.play();
      else player.pause();
    } catch {
      /* ignore */
    }
  }, [isActive, userPaused, player]);

  const togglePlay = useCallback(() => {
    setUserPaused((p) => !p);
  }, []);

  /** Set by a seek so auto-framing jumps there instead of sweeping. */
  const jumpRef = useRef(false);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds)) return;
      jumpRef.current = true;
      player.currentTime = Math.max(0, seconds);
      setProgressSeconds(seconds);
    },
    [player]
  );

  const customControls =
    showCustomControls && !useNativeVideoControls && !videoInitialLoading;

  const playing = isActive && !userPaused;
  // Chrome stays up while paused; while playing it fades out a few seconds after the last touch.
  const armHideTimer = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setChromeShown(false), CONTROLS_HIDE_MS);
  }, []);
  const revealChrome = useCallback(() => {
    setChromeShown(true);
    if (playing) armHideTimer();
  }, [playing, armHideTimer]);
  useEffect(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!playing) {
      setChromeShown(true);
      return;
    }
    armHideTimer();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [playing, armHideTimer]);

  const toggleMute = useCallback(() => {
    setIsMuted((m) => {
      try {
        player.muted = !m;
      } catch {
        /* ignore */
      }
      return !m;
    });
  }, [player]);

  const flashSeek = useCallback((side: "left" | "right") => {
    setSeekFlash({ side, key: Date.now() });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSeekFlash(null), 700);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const max = durationSeconds > 0 ? durationSeconds : Number.MAX_SAFE_INTEGER;
      seekTo(Math.max(0, Math.min(max, (player.currentTime ?? progressSeconds) + delta)));
    },
    [durationSeconds, player, progressSeconds, seekTo]
  );

  // ── Zoom: pinch, drag while zoomed, double-tap the middle to fill / fit ──
  const reserve = customControls && height > 280 ? CONTROLS_RESERVE + insets.bottom : 0;
  const viewW = width;
  const viewH = Math.max(1, height - reserve);
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (videoInitialLoading) return;
    const size = player.videoTrack?.size ?? player.availableVideoTracks?.[0]?.size;
    if (size && size.width > 0 && size.height > 0) setVideoSize({ w: size.width, h: size.height });
  }, [player, videoInitialLoading]);
  // Picture size at zoom 1 (contain), used to stop panning past the picture's edges.
  const shape = videoSize ?? framing?.frame ?? null;
  const contentW = shape ? Math.min(viewW, (viewH * shape.w) / shape.h) : viewW;
  const contentH = shape ? Math.min(viewH, (viewW * shape.h) / shape.w) : viewH;
  const fillZoom = fillZoomFor(viewW, viewH, videoSize?.w ?? 0, videoSize?.h ?? 0);

  const zoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startZoom = useSharedValue(1);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  useEffect(() => {
    onZoomChangeRef.current?.(zoomed);
  }, [zoomed]);
  useEffect(() => () => onZoomChangeRef.current?.(false), []);

  // The viewer took over from auto-framing (even if they pinched back out to 1x).
  const [manual, setManual] = useState(false);
  const pinchingRef = useRef(false);
  const onManualRef = useRef(onManualZoomChange);
  onManualRef.current = onManualZoomChange;
  useEffect(() => {
    onManualRef.current?.(manual);
  }, [manual]);
  const beginPinch = useCallback(() => {
    pinchingRef.current = true;
  }, []);
  // Also runs for a cancelled pinch, so auto-framing is never left suspended.
  const endPinch = useCallback(() => {
    if (!pinchingRef.current) return;
    pinchingRef.current = false;
    setManual(true);
  }, []);

  const resetZoom = useCallback(
    (animated: boolean) => {
      zoom.value = animated ? withTiming(1) : 1;
      tx.value = animated ? withTiming(0) : 0;
      ty.value = animated ? withTiming(0) : 0;
      setZoomed(false);
      setManual(false);
    },
    [zoom, tx, ty]
  );
  useEffect(() => {
    resetZoom(false);
    setVideoSize(null);
  }, [uri, resetZoom]);
  // Rotation invalidates a manual crop.
  useEffect(() => {
    resetZoom(false);
  }, [viewW, resetZoom]);
  const lastResetKey = useRef(zoomResetKey);
  useEffect(() => {
    if (lastResetKey.current === zoomResetKey) return;
    lastResetKey.current = zoomResetKey;
    resetZoom(true);
  }, [zoomResetKey, resetZoom]);

  // ── Auto-frame: follow the recording's content on an upright phone ──
  // Not counted as "zoomed", so swipe-to-close and the gallery keep working.
  const canFrame = !!framing && isPortraitPhone(viewW, viewH);
  const segment =
    canFrame && autoFrame ? segmentAt(framing.segments, progressSeconds * 1000) : null;
  const framedRef = useRef(false);
  const everFramedRef = useRef(false);
  useEffect(() => {
    if (manual || pinchingRef.current) {
      framedRef.current = false;
      return;
    }
    if (!segment || !framing) {
      if (framedRef.current) {
        framedRef.current = false;
        resetZoom(true);
      }
      return;
    }
    const target = frameTransform(segment, framing.frame, viewW, viewH);
    // First placement and seeks jump; content changes and mode switches ease.
    const animate = everFramedRef.current && !jumpRef.current;
    const to = (v: number) => (animate ? withTiming(v, { duration: 350 }) : v);
    zoom.value = to(target.zoom);
    tx.value = to(target.x);
    ty.value = to(target.y);
    framedRef.current = true;
    everFramedRef.current = true;
  }, [segment, framing, manual, viewW, viewH, zoom, tx, ty, resetZoom]);
  // Must stay after the effect above, which reads the flag.
  useEffect(() => {
    jumpRef.current = false;
  }, [progressSeconds]);

  const toggleFillZoom = useCallback(() => {
    if (canFrame) {
      if (manual) resetZoom(true);
      else onToggleAutoFrame?.();
      return;
    }
    if (zoom.value > 1.01) {
      resetZoom(true);
      return;
    }
    zoom.value = withTiming(fillZoom);
    tx.value = withTiming(0);
    ty.value = withTiming(0);
    setZoomed(true);
  }, [zoom, tx, ty, fillZoom, resetZoom, canFrame, manual, onToggleAutoFrame]);

  const zoomGesture = useMemo(() => {
    const clampT = (t: number, z: number, content: number, view: number) => {
      "worklet";
      const max = Math.max(0, (content * z - view) / 2);
      return Math.min(max, Math.max(-max, t));
    };
    const settle = () => {
      "worklet";
      if (zoom.value < 1.01) {
        zoom.value = withTiming(1);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        runOnJS(setZoomed)(false);
      } else {
        runOnJS(setZoomed)(true);
      }
    };
    const pinch = Gesture.Pinch()
      .onStart(() => {
        runOnJS(beginPinch)();
        startZoom.value = zoom.value;
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((e) => {
        const next = Math.min(MAX_VIDEO_ZOOM, Math.max(1, startZoom.value * e.scale));
        // Keep the point between the fingers under the fingers.
        const fx = e.focalX - viewW / 2;
        const fy = e.focalY - viewH / 2;
        const ratio = next / startZoom.value;
        zoom.value = next;
        tx.value = clampT(fx - (fx - startTx.value) * ratio, next, contentW, viewW);
        ty.value = clampT(fy - (fy - startTy.value) * ratio, next, contentH, viewH);
      })
      .onEnd(settle)
      .onFinalize(() => {
        runOnJS(endPinch)();
      });
    // One finger drags only once zoomed, so swipe-down-to-close and the gallery still work at 1x.
    const pan = Gesture.Pan()
      .enabled(zoomed)
      .averageTouches(true)
      .onStart(() => {
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((e) => {
        tx.value = clampT(startTx.value + e.translationX, zoom.value, contentW, viewW);
        ty.value = clampT(startTy.value + e.translationY, zoom.value, contentH, viewH);
      });
    return Gesture.Simultaneous(pinch, pan);
  }, [zoomed, viewW, viewH, contentW, contentH, zoom, tx, ty, startZoom, startTx, startTy, beginPinch, endPinch]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }],
  }));

  // Tap = play/pause (+ show controls). Double-tap left/right third = back/forward 5s.
  // Double-tap the middle = zoom to fill the screen / back to fit.
  const onSurfacePress = useCallback(
    (e: GestureResponderEvent) => {
      const x = e.nativeEvent.locationX;
      const side = x < width / 3 ? "left" : x > (width * 2) / 3 ? "right" : "center";
      const now = Date.now();
      const prev = lastTap.current;
      if (tapTimer.current) clearTimeout(tapTimer.current);
      if (prev && now - prev.at < DOUBLE_TAP_MS && prev.side === side && (side === "center" || zoomed)) {
        lastTap.current = null;
        toggleFillZoom();
        revealChrome();
        return;
      }
      if (prev && now - prev.at < DOUBLE_TAP_MS && prev.side === side && side !== "center") {
        lastTap.current = null;
        seekBy(side === "left" ? -DOUBLE_TAP_SEEK_SECONDS : DOUBLE_TAP_SEEK_SECONDS);
        flashSeek(side);
        revealChrome();
        return;
      }
      lastTap.current = { at: now, side };
      tapTimer.current = setTimeout(() => {
        lastTap.current = null;
        togglePlay();
        setChromeShown(true);
        // Playing again: restart the fade-out; pausing keeps the controls up.
        if (!playing) armHideTimer();
      }, DOUBLE_TAP_MS);
    },
    [width, seekBy, flashSeek, revealChrome, togglePlay, playing, armHideTimer, zoomed, toggleFillZoom]
  );

  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    []
  );

  const onChromeChangeRef = useRef(onChromeChange);
  onChromeChangeRef.current = onChromeChange;
  useEffect(() => {
    onChromeChangeRef.current?.({ visible: chromeShown, playing });
  }, [chromeShown, playing]);

  return (
    <View style={[styles.box, { width, height }]}>
      <Pressable
        style={styles.fill}
        onPress={customControls ? onSurfacePress : undefined}
        accessibilityRole={customControls ? "button" : undefined}
        accessibilityLabel={customControls ? "Show or hide player controls" : undefined}
      >
        <GestureHandlerRootView style={styles.fill}>
          <GestureDetector gesture={zoomGesture}>
            <View
              style={[styles.fill, styles.clip, reserve ? { height: viewH, marginBottom: reserve } : null]}
              collapsable={false}
            >
              <Animated.View style={[styles.fill, zoomStyle]}>
                <VideoView
                  player={player}
                  style={styles.fill}
                  contentFit="contain"
                  nativeControls={useNativeVideoControls}
                  // SurfaceView ignores transforms/clipping on Android, which zoom relies on.
                  surfaceType={Platform.OS === "android" ? "textureView" : undefined}
                />
              </Animated.View>
            </View>
          </GestureDetector>
        </GestureHandlerRootView>
      </Pressable>
      {customControls ? (
        <NetQwixVideoControls
          isPlaying={playing}
          visible={chromeShown}
          onInteract={revealChrome}
          onScrubbingChange={onScrubbingChange}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          progressSeconds={progressSeconds}
          durationSeconds={durationSeconds}
          bufferedSeconds={bufferedSeconds}
          isBuffering={isBuffering && !videoInitialLoading}
          onTogglePlay={togglePlay}
          onSeek={seekTo}
          playbackRate={playbackRate}
          onCyclePlaybackRate={onCyclePlaybackRate}
          isLandscape={isLandscape}
          onToggleLandscape={onToggleLandscape}
        />
      ) : null}
      {seekFlash ? (
        <View
          pointerEvents="none"
          style={[styles.seekFlash, seekFlash.side === "left" ? styles.seekFlashLeft : styles.seekFlashRight]}
        >
          <Text style={styles.seekFlashText}>
            {seekFlash.side === "left" ? `−${DOUBLE_TAP_SEEK_SECONDS}s` : `+${DOUBLE_TAP_SEEK_SECONDS}s`}
          </Text>
        </View>
      ) : null}
      {showInternalOverlay ? (
        <MediaLoadingOverlay
          message="Loading video"
          variant={loadingOverlayVariant}
        />
      ) : null}
    </View>
  );
}

/**
 * Unified image/video surface — branded loading, optional custom controls,
 * single loading signal for parents (fixes double-spinner viewers).
 */
export function NativeMediaSurface({
  uri,
  mode,
  width,
  height,
  isActive = true,
  startPaused = false,
  loadingMode = "internal",
  onLoadingChange,
  useNativeVideoControls = false,
  showCustomControls = true,
  onReady,
  onError,
  loadingOverlayVariant = "branded",
  playbackRate,
  onCyclePlaybackRate,
  isLandscape,
  onToggleLandscape,
  onScrubbingChange,
  onChromeChange,
  onZoomChange,
  framing,
  autoFrame,
  onToggleAutoFrame,
  onManualZoomChange,
  zoomResetKey,
}: NativeMediaSurfaceProps) {
  const readyOnce = useRef(false);
  const [imageLoading, setImageLoading] = useState(mode === "image");

  const publishLoading = useCallback(
    (loading: boolean) => {
      onLoadingChange?.(loading);
    },
    [onLoadingChange]
  );

  useEffect(() => {
    if (!uri?.trim()) onError?.();
  }, [uri, onError]);

  useEffect(() => {
    readyOnce.current = false;
    setImageLoading(mode === "image");
  }, [uri, mode]);

  useEffect(() => {
    if (loadingMode === "parent" && mode === "image") {
      publishLoading(imageLoading);
    }
  }, [imageLoading, loadingMode, mode, publishLoading]);

  const finishInitialLoad = useCallback(() => {
    if (readyOnce.current) return;
    readyOnce.current = true;
    setImageLoading(false);
    onReady?.();
  }, [onReady]);

  if (!uri?.trim()) {
    return <View style={[styles.box, { width, height }]} />;
  }

  if (mode === "video" && !shouldMountVideoPlayer(mode, isActive)) {
    return <View style={[styles.box, { width, height }]} />;
  }

  if (mode === "video") {
    return (
      <NativeVideoPlayer
        key={uri}
        uri={uri}
        width={width}
        height={height}
        isActive={isActive}
        startPaused={startPaused}
        loadingMode={loadingMode}
        onLoadingChange={onLoadingChange}
        useNativeVideoControls={useNativeVideoControls}
        showCustomControls={showCustomControls}
        onReady={onReady}
        onError={onError}
        loadingOverlayVariant={loadingOverlayVariant}
        playbackRate={playbackRate}
        onCyclePlaybackRate={onCyclePlaybackRate}
        isLandscape={isLandscape}
        onToggleLandscape={onToggleLandscape}
        onScrubbingChange={onScrubbingChange}
        onChromeChange={onChromeChange}
        onZoomChange={onZoomChange}
        framing={framing}
        autoFrame={autoFrame}
        onToggleAutoFrame={onToggleAutoFrame}
        onManualZoomChange={onManualZoomChange}
        zoomResetKey={zoomResetKey}
      />
    );
  }

  const showImageSkeleton = imageLoading && loadingMode === "internal";

  return (
    <View style={[styles.box, { width, height }]}>
      {showImageSkeleton ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Skeleton width={width} height={height} radius={0} />
        </View>
      ) : null}
      <Image
        source={{ uri }}
        style={[styles.fill, { opacity: imageLoading ? 0 : 1 }]}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={240}
        onLoad={() => finishInitialLoad()}
        onError={() => {
          setImageLoading(false);
          onError?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: immersiveMediaColors.background,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  clip: { overflow: "hidden" },
  fill: {
    width: "100%",
    height: "100%",
  },
  seekFlash: {
    position: "absolute",
    top: "42%",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  seekFlashLeft: { left: "12%" },
  seekFlashRight: { right: "12%" },
  seekFlashText: { color: "#fff", fontSize: 15, fontWeight: "700" },
});
