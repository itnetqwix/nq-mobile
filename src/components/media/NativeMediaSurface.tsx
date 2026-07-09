import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { Skeleton } from "../ui/Skeleton";
import { immersiveMediaColors } from "../../theme";
import { MediaLoadingOverlay } from "./MediaLoadingOverlay";
import { NetQwixVideoControls } from "./NetQwixVideoControls";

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
};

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
}: NativeMediaSurfaceProps) {
  const readyOnce = useRef(false);
  const [imageLoading, setImageLoading] = useState(mode === "image");
  const [videoInitialLoading, setVideoInitialLoading] = useState(mode === "video");
  const [isBuffering, setIsBuffering] = useState(false);
  const [userPaused, setUserPaused] = useState(startPaused);
  const [progressSeconds, setProgressSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);

  const player = useVideoPlayer(mode === "video" && uri ? { uri } : null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
  });

  const showInternalOverlay =
    loadingMode === "internal" && mode === "video" && videoInitialLoading;

  const publishLoading = useCallback(
    (loading: boolean) => {
      onLoadingChange?.(loading);
    },
    [onLoadingChange]
  );

  useEffect(() => {
    readyOnce.current = false;
    setImageLoading(mode === "image");
    setVideoInitialLoading(mode === "video");
    setIsBuffering(false);
    setUserPaused(startPaused);
    setProgressSeconds(0);
    setDurationSeconds(0);
  }, [uri, mode, startPaused]);

  useEffect(() => {
    const loading =
      mode === "image" ? imageLoading : videoInitialLoading;
    if (loadingMode === "parent") publishLoading(loading);
  }, [
    imageLoading,
    videoInitialLoading,
    loadingMode,
    mode,
    publishLoading,
  ]);

  const finishInitialLoad = useCallback(() => {
    if (readyOnce.current) return;
    readyOnce.current = true;
    if (mode === "image") setImageLoading(false);
    else {
      setVideoInitialLoading(false);
      if (isActive && !startPaused) {
        setUserPaused(false);
        try {
          player.play();
        } catch {
          /* ignore */
        }
      }
    }
    onReady?.();
  }, [mode, onReady, isActive, startPaused, player]);

  useEventListener(player, "statusChange", ({ status, error }) => {
    if (mode !== "video") return;
    if (status === "error") {
      onError?.();
      return;
    }
    if (status === "loading") {
      setIsBuffering(true);
      return;
    }
    if (status === "readyToPlay") {
      setIsBuffering(false);
      setDurationSeconds(player.duration || 0);
      finishInitialLoad();
    }
  });

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (mode !== "video") return;
    setProgressSeconds(currentTime || 0);
    if (player.duration > 0) setDurationSeconds(player.duration);
  });

  useEventListener(player, "playingChange", ({ isPlaying }) => {
    if (mode !== "video") return;
    if (!readyOnce.current && isPlaying) finishInitialLoad();
  });

  useEffect(() => {
    if (mode !== "video") return;
    const shouldPlay = isActive && !userPaused;
    try {
      if (shouldPlay) player.play();
      else player.pause();
    } catch {
      /* ignore */
    }
  }, [isActive, mode, userPaused, player]);

  const togglePlay = useCallback(() => {
    setUserPaused((p) => !p);
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      player.currentTime = Math.max(0, seconds);
      setProgressSeconds(seconds);
    },
    [player]
  );

  if (!uri?.trim()) {
    onError?.();
    return <View style={[styles.box, { width, height }]} />;
  }

  if (mode === "video") {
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
            isBuffering={isBuffering && !videoInitialLoading}
            onTogglePlay={togglePlay}
            onSeek={seekTo}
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

  const showImageSkeleton =
    imageLoading && loadingMode === "internal";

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
