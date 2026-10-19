import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { Skeleton } from "../ui/Skeleton";
import { immersiveMediaColors } from "../../theme";
import { MediaLoadingOverlay } from "./MediaLoadingOverlay";
import { NetQwixVideoControls } from "./NetQwixVideoControls";

export const MEDIA_LOAD_TIMEOUT_MS = 25_000;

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
}: NativeVideoPlayerProps) {
  const readyOnce = useRef(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [videoInitialLoading, setVideoInitialLoading] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [userPaused, setUserPaused] = useState(startPaused);
  const [progressSeconds, setProgressSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [bufferedSeconds, setBufferedSeconds] = useState(0);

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

  const seekTo = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds)) return;
      player.currentTime = Math.max(0, seconds);
      setProgressSeconds(seconds);
    },
    [player]
  );

  const customControls =
    showCustomControls && !useNativeVideoControls && !videoInitialLoading;

  return (
    <View style={[styles.box, { width, height }]}>
      <Pressable
        style={styles.fill}
        onPress={customControls ? togglePlay : undefined}
        accessibilityRole={customControls ? "button" : undefined}
        accessibilityLabel={customControls ? "Toggle playback" : undefined}
      >
        <VideoView
          player={player}
          style={styles.fill}
          contentFit="contain"
          nativeControls={useNativeVideoControls}
        />
      </Pressable>
      {customControls ? (
        <NetQwixVideoControls
          isPlaying={isActive && !userPaused}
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
  fill: {
    width: "100%",
    height: "100%",
  },
});
