/**
 * UserBox / UserBoxMini — native RN port of the web
 * `app/components/portrait-calling/user-box.jsx`.
 *
 * `react-native-webrtc` provides `<RTCView />` to render a `MediaStream` ID
 * natively (HW-accelerated). When a stream is unavailable (camera off, peer not
 * yet joined) we fall back to the participant avatar + name overlay.
 *
 * The mini variant is draggable inside its container so the user can re-park
 * their own preview tile out of the way of the remote feed, matching the web
 * mini box behaviour.
 */

import React, { useContext, useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { RTCView, type MediaStream } from "react-native-webrtc";

import { Avatar } from "@/components/ui";
import { SpeakingWave } from "./SpeakingWave";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import type { CallParticipant } from "../types";
import { meetingTheme } from "../meetingTheme";
import { RemoteVideoStateContext } from "./RemoteVideoStateContext";
import { StreamConnectingGlass } from "./StreamConnectingGlass";

function resolveAvatarUri(profilePicture?: string | null): string | null {
  const uri = getS3ImageUrl(profilePicture);
  if (!uri) return null;
  if (uri.startsWith("http://") || uri.startsWith("https://")) return uri;
  return null;
}

export type UserBoxProps = {
  user: CallParticipant | null;
  stream: MediaStream | null;
  /** Hide the video tile and show the avatar instead (camera off / waiting). */
  isStreamOff?: boolean;
  /** Mute the AUDIO element (we always mute the local preview to avoid feedback). */
  muted?: boolean;
  /** Local preview mirror (default false in live lessons for WYSIWYG coaching). */
  mirrorPreview?: boolean;
  /**
   * Android SurfaceView stacking. Raise above capture hosts / other RTCViews
   * when multiple views share a stream (practice + LiveVideoCaptureHost).
   */
  zOrder?: number;
  selected?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Label shown above the avatar fallback. */
  fallbackLabel?: string;
  /** Overrides default "Camera off" / "Connecting…" when stream is off. */
  streamOffHint?: string;
  /** PIP tile: camera-off avatar + first name must fit without clipping. */
  compact?: boolean;
  /**
   * Show the glass "video is starting" loader while this tile is open and has no video.
   * Pass false for a parked / hidden tile — a loader on a closed box makes no sense.
   */
  showConnectingLoader?: boolean;
  /** 0–1 Meet-style speaking level for the pulsing ring. */
  speakingLevel?: number;
  /** Right inset of the speaking-wave badge (PiP leaves room for its hide button). */
  waveInsetRight?: number;
};

/** First word only — PIP tiles are too short for a wrapped full name. */
export function pipFirstName(name: string): string {
  const token = name.trim().split(/\s+/)[0];
  return token || name;
}

export function UserBox({
  user,
  stream,
  isStreamOff,
  muted = false,
  mirrorPreview = false,
  zOrder,
  style,
  fallbackLabel,
  streamOffHint,
  compact = false,
  showConnectingLoader = true,
  speakingLevel = 0,
  waveInsetRight,
  onPress,
}: UserBoxProps) {
  const remoteVideo = useContext(RemoteVideoStateContext);
  const streamId = (stream as any)?.toURL?.() ?? null;
  const videoTrackCount = stream?.getVideoTracks?.()?.length ?? 0;
  const liveVideoTracks =
    stream
      ?.getVideoTracks?.()
      ?.filter((t) => (t as unknown as MediaStreamTrack).readyState !== "ended") ?? [];
  const hasLiveVideo = liveVideoTracks.length > 0;
  const displayName =
    user?.fullname || user?.fullName || fallbackLabel || "Waiting…";
  const shownName = compact ? pipFirstName(displayName) : displayName;
  const avatarUri = useMemo(
    () => resolveAvatarUri(user?.profile_picture),
    [user?.profile_picture]
  );

  // Latch the last good stream URL so brief track churn (audio/video subscribe
  // order, ICE restart) does not tear down RTCView into the connecting glass.
  const lastGoodStreamIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (isStreamOff) {
      lastGoodStreamIdRef.current = null;
      return;
    }
    if (streamId && hasLiveVideo) {
      lastGoodStreamIdRef.current = streamId;
    }
  }, [isStreamOff, streamId, hasLiveVideo, videoTrackCount]);

  const boxStyle = [styles.box, style];
  const stickyStreamId =
    !isStreamOff && (hasLiveVideo ? streamId : lastGoodStreamIdRef.current);
  const hasVideo = !!stickyStreamId;
  // "Connecting" = we expect video (not explicitly toggled off) but the
  // remote/local track hasn't arrived yet. Mirrors web's
  // `remoteVideoOn && !remoteHasVideo` spinner overlay in MeetingLiveStage —
  // this must show even when only one participant is in the room.
  const isConnecting = !isStreamOff && !hasVideo;
  // The remote tile is flagged "off" while no stream exists yet, so `isConnecting` alone never
  // fires for the peer — the surface says when the peer is in the lesson and video is pending.
  const isRemoteConnecting =
    remoteVideo.connecting &&
    !!user?._id &&
    String(user._id) === remoteVideo.peerId;
  const showGlass =
    showConnectingLoader && !hasVideo && (isConnecting || isRemoteConnecting);

  const media = hasVideo ? (
    <RTCView
      // Stable key while sticky — remounting on every streamURL churn blanks the tile.
      key={stickyStreamId ?? "no-stream"}
      streamURL={stickyStreamId!}
      objectFit="cover"
      mirror={mirrorPreview && muted}
      zOrder={zOrder}
      style={StyleSheet.absoluteFill}
    />
  ) : showGlass ? (
    <StreamConnectingGlass avatarUri={avatarUri} name={shownName} compact={compact} />
  ) : (
    <View style={[styles.avatarWrap, compact && styles.avatarWrapPip]}>
      {compact ? (
        <Avatar uri={user?.profile_picture} name={shownName} size="lg" />
      ) : avatarUri ? (
        <Image
          source={{ uri: avatarUri }}
          style={styles.avatar}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.avatar, styles.avatarPlaceholder]}>
          <Text style={styles.avatarInitial}>
            {(shownName?.[0] ?? "?").toUpperCase()}
          </Text>
        </View>
      )}
      <Text
        style={[styles.fallbackName, compact && styles.fallbackNamePip]}
        numberOfLines={compact ? 1 : undefined}
        ellipsizeMode="tail"
      >
        {shownName}
      </Text>
      {compact ? null : isStreamOff ? (
        <Text style={styles.waitingHint}>
          {streamOffHint ?? "Camera off"}
        </Text>
      ) : null}
    </View>
  );

  const wave = (
    <SpeakingWave
      level={speakingLevel}
      insetRight={waveInsetRight}
      size={compact ? 22 : 28}
    />
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={boxStyle}
        accessibilityRole="button"
        accessibilityLabel={shownName}
      >
        {media}
        {wave}
      </Pressable>
    );
  }

  return (
    <View style={boxStyle}>
      {media}
      {wave}
    </View>
  );
}

export type UserBoxMiniProps = UserBoxProps & {
  /** When `false`, the mini box stays parked in the corner (no drag). */
  draggable?: boolean;
  initialOffset?: { x: number; y: number };
};

/**
 * Draggable small preview tile. Local user always renders here in the
 * `OneOnOne` layout, mirroring the web mini-box.
 */
export function UserBoxMini({
  draggable = true,
  initialOffset = { x: 0, y: 0 },
  ...rest
}: UserBoxMiniProps) {
  const pan = useRef(
    new Animated.ValueXY({ x: initialOffset.x, y: initialOffset.y })
  ).current;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => draggable,
        onMoveShouldSetPanResponder: () => draggable,
        onPanResponderGrant: () => {
          pan.setOffset({
            x: (pan.x as any)._value,
            y: (pan.y as any)._value,
          });
        },
        onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: () => pan.flattenOffset(),
      }),
    [draggable, pan]
  );

  return (
    <Animated.View
      style={[
        styles.miniWrap,
        { transform: [{ translateX: pan.x }, { translateY: pan.y }] },
      ]}
      {...responder.panHandlers}
    >
      <UserBox {...rest} style={styles.miniBox} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    width: "100%",
    backgroundColor: meetingTheme.videoPlaceholder,
    borderRadius: 16,
    // SurfaceView + overflow:hidden → black preview on many Android devices.
    overflow: Platform.OS === "ios" ? "hidden" : "visible",
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  avatarWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: meetingTheme.surface,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 999,
  },
  avatarWrapPip: {
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  avatarPlaceholder: {
    backgroundColor: meetingTheme.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontSize: 36,
    color: meetingTheme.white,
    fontWeight: "700",
  },
  fallbackName: {
    color: meetingTheme.text,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  fallbackNamePip: {
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 2,
    width: "100%",
  },
  waitingHint: {
    color: meetingTheme.textMuted,
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  miniWrap: {
    position: "absolute",
    right: 16,
    bottom: 120,
    width: 110,
    height: 160,
    zIndex: 50,
  },
  miniBox: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: meetingTheme.borderOnDark40,
  },
});
