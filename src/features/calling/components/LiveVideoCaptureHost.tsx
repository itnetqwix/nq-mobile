/**
 * Dedicated RTCView for live screenshots.
 * Android skips compositing far off-screen surfaces → black JPEGs.
 * Keep the host on-screen at near-zero opacity so the decoder still paints.
 *
 * Live tiles must use higher RTCView `zOrder` (see DualLiveStage / PracticeStudio) —
 * Android SurfaceViews ignore View opacity/zIndex and a full-size host blacks the stage.
 */

import React from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { RTCView, type MediaStream } from "react-native-webrtc";
import { meetingTheme } from "../meetingTheme";

const HOST_WIDTH = 1080;
/** Match previous landscape capture footprint (portrait 1920 covered the whole phone). */
const HOST_HEIGHT = 720;

type Props = {
  stream: MediaStream | null;
  captureRef: React.RefObject<ViewInstance | null>;
  /**
   * OS/third-party capture lock: unmount RTCView entirely. Opacity alone still
   * leaks video into iOS ReplayKit (Metal layers ignore RN opacity overlays).
   */
  detachStream?: boolean;
};

export function LiveVideoCaptureHost({
  stream,
  captureRef,
  detachStream = false,
}: Props) {
  const streamId = detachStream
    ? null
    : ((stream as { toURL?: () => string } | null)?.toURL?.() ?? null);
  const videoTracks = detachStream
    ? 0
    : (stream?.getVideoTracks?.()?.length ?? 0);
  const rtcKey = streamId ? `${streamId}-v${videoTracks}` : "idle";

  return (
    <View
      ref={captureRef}
      collapsable={false}
      style={styles.host}
      pointerEvents="none"
      // Android: tiny opacity keeps the SurfaceView in the compositor.
      needsOffscreenAlphaCompositing={Platform.OS === "android"}
    >
      {streamId ? (
        <RTCView
          key={rtcKey}
          streamURL={streamId}
          objectFit="cover"
          style={styles.rtc}
          zOrder={0}
        />
      ) : (
        <View style={styles.placeholder} />
      )}
    </View>
  );
}

/**
 * Android WebView skips far off-screen surfaces (black captures).
 * Keep the host on-screen at near-zero opacity on **both** platforms.
 */
const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: 0,
    top: 0,
    width: HOST_WIDTH,
    height: HOST_HEIGHT,
    backgroundColor: meetingTheme.captureBg,
    overflow: "hidden",
    opacity: 0.02,
    zIndex: -1,
    elevation: 0,
  },
  rtc: {
    width: HOST_WIDTH,
    height: HOST_HEIGHT,
    backgroundColor: meetingTheme.captureBg,
  },
  placeholder: {
    flex: 1,
    backgroundColor: meetingTheme.captureBg,
  },
});
