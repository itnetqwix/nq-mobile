import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  RTCView,
  mediaDevices,
  type MediaStream,
  type MediaStreamTrack,
} from "react-native-webrtc";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useZizzyStore } from "../../ai/zizzyStore";
import { ClipThumbnailImage } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import {
  fetchLessonCallSlotStatus,
  postLessonCallSlotTakeover,
} from "../api/lessonCallSlotApi";
import { fetchSessionJoinReadiness, type SessionJoinReadiness } from "../sessionLiveApi";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import { precallNetworkLabel } from "../meetingUx";
import { meetingTheme } from "../meetingTheme";
import { useCallPreferences } from "../useCallPreferences";
import { useAudioRoute } from "../useAudioRoute";
import { Icon } from "@/components/ui";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import { playableBookingClips } from "../clipSyncUtils";
import { prewarmBookingClipUrls } from "../clipScrubLocalCache";

type Quality = "fast" | "good" | "weak" | "unknown";

type NetworkProbe = {
  loading: boolean;
  quality: Quality;
  rttMs: number | null;
  mbps: number | null;
};

type Props = {
  lessonId: string;
  onJoin: (preferences: {
    blurEnabled: boolean;
    joinAudioOnly?: boolean;
    startWithMicOff?: boolean;
    startWithCameraOff?: boolean;
  }) => void;
  onCancel: () => void;
};

/**
 * Pre-call lobby. Trainee/trainer lands here before the actual session
 * mounts, so they can:
 *   - confirm their camera frames a usable shot
 *   - speak into the mic and watch a live level meter
 *   - see how well their connection will support video
 *   - flip the background-blur preference on/off
 *
 * The lobby acquires its own short-lived `getUserMedia` stream for the
 * preview; we stop all tracks when the user taps Join so the underlying
 * call engine can re-acquire its own (this avoids "device busy" issues
 * on some Android handsets).
 */
/** Soft breathing camera glyph while the preview stream spins up. */
function PulsingCameraPlaceholder() {
  const reduceMotion = useReduceMotion();
  const pulse = useSharedValue(0.45);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: 0.94 + pulse.value * 0.06 }],
  }));
  return (
    <Animated.View
      style={[
        {
          width: 72,
          height: 72,
          borderRadius: 36,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: meetingTheme.previewIconMuted + "33",
        },
        style,
      ]}
    >
      <Icon name="videocam-outline" size={30} color={meetingTheme.text} />
    </Animated.View>
  );
}

/** Tells the user whether the other participant is already online. */
function PeerReadyStrip({
  peer,
  online,
}: {
  peer: NonNullable<SessionJoinReadiness["peer"]>;
  online: boolean;
}) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const ring = useSharedValue(0);
  const firstName = (peer.fullname ?? "").trim().split(/\s+/)[0] || (peer.role === "trainer" ? "Your coach" : "Your student");

  useEffect(() => {
    if (online) haptics.tap();
    if (!online || reduceMotion) {
      cancelAnimation(ring);
      ring.value = 0;
      return;
    }
    ring.value = withRepeat(withTiming(1, { duration: 1400 }), -1, false);
  }, [online, reduceMotion, ring]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 1 - ring.value,
    transform: [{ scale: 1 + ring.value * 1.6 }],
  }));

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.sm,
        marginBottom: space.sm,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: online ? c.success + "55" : c.border,
        backgroundColor: online ? c.success + "12" : c.surfaceElevated,
      }}
      accessibilityLiveRegion="polite"
    >
      <ProfileAvatar user={peer as Record<string, unknown>} name={peer.fullname ?? ""} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.bodySm, { color: c.text, fontWeight: "700" }]} numberOfLines={1}>
          {online ? `${firstName} is online` : `Waiting for ${firstName}`}
        </Text>
        <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
          {online ? "Ready when you are, join to start" : "You can join now; they'll see you as soon as they arrive"}
        </Text>
      </View>
      <View style={{ width: 12, height: 12, alignItems: "center", justifyContent: "center" }}>
        {online ? (
          <Animated.View
            style={[
              { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: c.success },
              ringStyle,
            ]}
          />
        ) : null}
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: online ? c.success : c.neutral300 }} />
      </View>
    </View>
  );
}

export function PrecallLobbyScreen({ lessonId, onJoin, onCancel }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { isOnline } = useOnlinePresence();
  useEffect(() => () => useZizzyStore.getState().clearAvoid("lobby"), []);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const {
    blurEnabled,
    joinAudioOnly: savedJoinAudioOnly,
    setBlurEnabled: persistBlurEnabled,
    setJoinAudioOnly: persistJoinAudioOnly,
    setDefaultMicOn,
    setDefaultCameraOn,
  } = useCallPreferences();
  const [joinAudioOnly, setJoinAudioOnly] = useState(savedJoinAudioOnly);
  const [localBlurEnabled, setLocalBlurEnabled] = useState(blurEnabled);
  const [network, setNetwork] = useState<NetworkProbe>({
    loading: true,
    quality: "unknown",
    rttMs: null,
    mbps: null,
  });
  const [callSlotBlocked, setCallSlotBlocked] = useState(false);
  const [callSlotCanTakeOver, setCallSlotCanTakeOver] = useState(false);
  const [callSlotMessage, setCallSlotMessage] = useState<string | null>(null);
  const [callSlotChecking, setCallSlotChecking] = useState(true);
  const [takeoverBusy, setTakeoverBusy] = useState(false);

  const {
    data: readiness,
    isLoading: readinessLoading,
    isError: readinessError,
  } = useQuery({
    queryKey: queryKeys.sessions.joinReadiness(lessonId),
    queryFn: () => fetchSessionJoinReadiness(lessonId),
    staleTime: 30_000,
  });

  // Phase-1: download up to 2 booking clips while user is still in lobby so
  // ClipPlayer can open file:// after Join (faster VIDEO_READY).
  useEffect(() => {
    if (!readiness?.clips?.length) return;
    const playable = playableBookingClips(null, readiness.clips);
    prewarmBookingClipUrls(
      playable.map((c) => getClipPlaybackUrl(c)),
      2
    );
  }, [readiness?.clips]);

  const applyCallSlotStatus = useCallback(
    (status: { canJoin?: boolean; canTakeOver?: boolean; reason?: string }) => {
      if (status.canJoin === false) {
        setCallSlotBlocked(true);
        setCallSlotCanTakeOver(!!status.canTakeOver);
        setCallSlotMessage(
          status.canTakeOver
            ? "This lesson is open on another device. You can take over here to continue on this phone."
            : "This lesson is already active on another device. Leave that session first, then try again."
        );
      } else {
        setCallSlotBlocked(false);
        setCallSlotCanTakeOver(false);
        setCallSlotMessage(null);
      }
    },
    []
  );

  const streamRef = useRef<MediaStream | null>(null);
  const audioRoute = useAudioRoute();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ms = (await mediaDevices.getUserMedia({
          audio: true,
          video: {
            facingMode: "user",
            // Keep the lobby preview intentionally lighter than the real lesson.
            // We tear this stream down before the meeting engine reacquires media,
            // so a smaller preview reduces the "camera starting" delay on join.
            width: { ideal: 480 },
            height: { ideal: 854 },
            frameRate: { ideal: 15, max: 24 },
          },
        })) as unknown as MediaStream;
        if (cancelled) {
          ms.getTracks().forEach((t: MediaStreamTrack) => t.stop());
          return;
        }
        streamRef.current = ms;
        setStream(ms);
      } catch (err) {
        if (!cancelled) setPermissionDenied(true);
      }
    })();
    return () => {
      cancelled = true;
      const s = streamRef.current;
      if (s) {
        try {
          s.getTracks().forEach((t: MediaStreamTrack) => t.stop());
        } catch {
          /* noop */
        }
      }
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!stream) return;
    stream.getAudioTracks().forEach((track: MediaStreamTrack) => {
      track.enabled = micOn;
    });
  }, [stream, micOn]);

  useEffect(() => {
    if (!stream) return;
    stream.getVideoTracks().forEach((track: MediaStreamTrack) => {
      track.enabled = cameraOn;
    });
  }, [stream, cameraOn]);

  const runNetworkProbe = useCallback(async () => {
    setNetwork({ loading: true, quality: "unknown", rttMs: null, mbps: null });
    const pingUrl = `https://www.google.com/generate_204?ts=${Date.now()}`;
    const pingSamples: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const started = Date.now();
      try {
        await fetch(`${pingUrl}&p=${i}`, { method: "GET", cache: "no-store" as any });
        pingSamples.push(Date.now() - started);
      } catch {
        // keep trying next sample
      }
    }
    const rttMs = pingSamples.length
      ? Math.round(pingSamples.reduce((sum, v) => sum + v, 0) / pingSamples.length)
      : null;
    if (rttMs == null) {
      setNetwork({ loading: false, quality: "weak", rttMs: null, mbps: null });
      return;
    }

    let mbps: number | null = null;
    try {
      const probeUrl = `https://speed.cloudflare.com/__down?bytes=250000&ts=${Date.now()}`;
      const dlStart = Date.now();
      const res = await fetch(probeUrl, { cache: "no-store" as any });
      const blob = await res.blob();
      const elapsedSec = Math.max(0.01, (Date.now() - dlStart) / 1000);
      const bytes = (blob as any).size ?? 5000;
      mbps = (bytes * 8) / (elapsedSec * 1_000_000);
    } catch {
      mbps = null;
    }

    let quality: Quality = "good";
    if ((rttMs ?? 0) < 90 && (mbps ?? 0) > 1.5) quality = "fast";
    else if ((rttMs ?? 0) > 260 || (mbps !== null && mbps < 0.4)) quality = "weak";
    setNetwork({ loading: false, quality, rttMs, mbps });
  }, []);

  useEffect(() => {
    void runNetworkProbe();
  }, [runNetworkProbe]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setCallSlotChecking(true);
      try {
        const status = await fetchLessonCallSlotStatus(lessonId);
        if (!cancelled) applyCallSlotStatus(status);
      } catch {
        if (!cancelled && readiness?.call_slot) {
          applyCallSlotStatus(readiness.call_slot);
        } else if (!cancelled && !readinessLoading && readinessError) {
          setCallSlotBlocked(false);
          setCallSlotCanTakeOver(false);
          setCallSlotMessage(null);
        } else if (!cancelled && !readinessLoading) {
          setCallSlotBlocked(false);
          setCallSlotCanTakeOver(false);
          setCallSlotMessage(null);
        }
      } finally {
        if (!cancelled) setCallSlotChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, applyCallSlotStatus, readiness?.call_slot, readinessLoading, readinessError]);

  useEffect(() => {
    if (readinessLoading || !readiness?.call_slot) return;
    applyCallSlotStatus(readiness.call_slot);
    setCallSlotChecking(false);
  }, [readiness?.call_slot, readinessLoading, applyCallSlotStatus]);

  useEffect(() => {
    setLocalBlurEnabled(blurEnabled);
  }, [blurEnabled]);

  useEffect(() => {
    setJoinAudioOnly(savedJoinAudioOnly);
  }, [savedJoinAudioOnly]);

  const handleBlurToggle = async (next: boolean) => {
    setLocalBlurEnabled(next);
    await persistBlurEnabled(next);
  };

  const handleFlipCamera = () => {
    const track = stream?.getVideoTracks?.()[0] as (MediaStreamTrack & { _switchCamera?: () => void }) | undefined;
    if (track?._switchCamera) {
      track._switchCamera();
    }
  };

  const releasePreviewTracks = () => {
    const s = streamRef.current;
    if (s) {
      try {
        s.getTracks().forEach((t: MediaStreamTrack) => t.stop());
      } catch {
        /* noop */
      }
    }
    streamRef.current = null;
    setStream(null);
  };

  const serverJoinBlocked = readiness?.can_join === false;
  const departureRejoinBlocked = readiness?.join_code === "departure_rejoin_blocked";
  const serverJoinMessage = departureRejoinBlocked
    ? readiness?.join_block_reason ??
      "You have another session during this time and cannot rejoin this lesson."
    : readiness?.join_block_reason ?? readiness?.join_policy?.block_reason ?? null;

  const joinGateBlocked =
    serverJoinBlocked || (callSlotBlocked && !callSlotCanTakeOver);

  const handleJoin = (audioOnly = false) => {
    if (serverJoinBlocked) {
      Alert.alert(
        "Cannot join yet",
        serverJoinMessage ?? "This lesson is not ready to join."
      );
      return;
    }
    if (callSlotBlocked && !callSlotCanTakeOver) {
      Alert.alert(
        "Session active elsewhere",
        callSlotMessage ??
          "This lesson is already open on another device."
      );
      return;
    }
    haptics.success();
    releasePreviewTracks();
    const useAudioOnly = audioOnly || joinAudioOnly;
    void persistJoinAudioOnly(useAudioOnly);
    void setDefaultMicOn(micOn);
    void setDefaultCameraOn(cameraOn && !useAudioOnly);
    onJoin({
      blurEnabled: localBlurEnabled,
      joinAudioOnly: useAudioOnly,
      startWithMicOff: !micOn,
      startWithCameraOff: !cameraOn || useAudioOnly,
    });
  };

  const handleTakeoverAndJoin = async () => {
    if (!callSlotCanTakeOver || takeoverBusy) return;
    setTakeoverBusy(true);
    try {
      await postLessonCallSlotTakeover(lessonId);
      setCallSlotBlocked(false);
      setCallSlotCanTakeOver(false);
      setCallSlotMessage(null);
      haptics.success();
      releasePreviewTracks();
      onJoin({
        blurEnabled: localBlurEnabled,
        joinAudioOnly: joinAudioOnly,
        startWithMicOff: !micOn,
        startWithCameraOff: !cameraOn || joinAudioOnly,
      });
    } catch {
      Alert.alert(
        "Could not take over",
        "Another device may still be in this lesson. Try again in a moment."
      );
    } finally {
      setTakeoverBusy(false);
    }
  };

  const videoTrack = stream?.getVideoTracks?.()[0];
  const streamId = (stream as unknown as { toURL?: () => string })?.toURL?.();

  const networkColor =
    network.quality === "fast"
      ? c.success
      : network.quality === "weak"
        ? c.error
        : network.quality === "good"
          ? c.warning
          : c.textMuted;

  const networkLabel = precallNetworkLabel(network.quality, network.loading);
  const previewMaxHeight = Math.round(Dimensions.get("window").height * 0.4);

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.shell, { paddingBottom: space.sm }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {readiness?.mixed_client_warning ? (
        <View
          style={[
            styles.slotBanner,
            {
              backgroundColor: c.warning + "22",
              borderColor: c.warning,
            },
          ]}
        >
          <Icon name="warning-outline" size={18} color={c.warning} />
          <Text style={[styles.slotBannerText, { color: c.text }]}>
            {readiness.mixed_client_warning}
          </Text>
        </View>
      ) : null}

      <View style={styles.headerRow}>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityLabel="Cancel">
          <Icon name="close" size={26} color={c.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: c.text }]}>
            {t("precall.title")}
          </Text>
          <Text style={[styles.headerSub, { color: c.textMuted }]}>
            {t("precall.subtitle")}
          </Text>
        </View>
      </View>

      {readiness?.peer ? (
        <PeerReadyStrip
          peer={readiness.peer}
          online={isOnline(readiness.peer._id)}
        />
      ) : null}

      <View style={[styles.previewWrap, { backgroundColor: meetingTheme.previewBg, maxHeight: previewMaxHeight, height: previewMaxHeight }]}>
        {streamId && videoTrack && cameraOn ? (
          <RTCView
            streamURL={streamId}
            style={styles.preview}
            objectFit="cover"
            mirror
            zOrder={1}
          />
        ) : (
          <View style={styles.previewPlaceholder}>
            {permissionDenied ? (
              <>
                <Icon name="alert-circle-outline" size={32} color={meetingTheme.permissionDeniedIcon} />
                <Text style={styles.previewText}>
                  {t("precall.permissionDenied")}
                </Text>
                <Pressable
                  onPress={() => void Linking.openSettings()}
                  style={[styles.settingsLink, { borderColor: c.brandAccent }]}
                >
                  <Text style={[styles.settingsLinkText, { color: c.brandAccent }]}>
                    Open Settings
                  </Text>
                </Pressable>
              </>
            ) : !stream ? (
              <>
                <PulsingCameraPlaceholder />
                <Text style={styles.previewText}>{t("precall.starting")}</Text>
              </>
            ) : (
              <>
                <Icon name="videocam-off-outline" size={32} color={meetingTheme.previewIconMuted} />
                <Text style={styles.previewText}>{t("precall.cameraOff")}</Text>
              </>
            )}
          </View>
        )}

        <View style={styles.previewControls}>
          <Pressable
            onPress={() => setCameraOn((v) => !v)}
            style={[
              styles.previewToggle,
              { backgroundColor: cameraOn ? meetingTheme.toggleOnBg : meetingTheme.toggleOffBg },
            ]}
            accessibilityLabel={cameraOn ? "Turn camera off" : "Turn camera on"}
          >
            <Icon
              name={cameraOn ? "videocam" : "videocam-off"}
              size={18}
              color={meetingTheme.text}
            />
          </Pressable>
          <Pressable
            onPress={() => setMicOn((v) => !v)}
            style={[
              styles.previewToggle,
              { backgroundColor: micOn ? meetingTheme.toggleOnBg : meetingTheme.toggleOffBg },
            ]}
            accessibilityLabel={micOn ? "Mute mic" : "Unmute mic"}
          >
            <Icon name={micOn ? "mic" : "mic-off"} size={18} color={meetingTheme.text} />
          </Pressable>
          <Pressable
            onPress={handleFlipCamera}
            style={styles.previewToggle}
            accessibilityLabel="Switch front and back camera"
          >
            <Icon name="camera-reverse-outline" size={18} color={meetingTheme.text} />
          </Pressable>
        </View>
      </View>

      {readiness ? (
        <View style={[styles.sessionBrief, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
          <Text style={[styles.briefTitle, { color: c.text }]}>
            {readiness.peer?.fullname
              ? `Lesson with ${readiness.peer.fullname}`
              : "Your upcoming lesson"}
          </Text>
          {readiness.duration_minutes ? (
            <Text style={[styles.briefMeta, { color: c.textMuted }]}>
              {readiness.duration_minutes} min
              {readiness.is_instant ? " · Instant lesson" : " · Scheduled"}
            </Text>
          ) : null}
          {readiness.clip_count > 0 ? (
            <Text style={[styles.briefMeta, { color: c.textMuted }]}>
              {readiness.clip_count} clip{readiness.clip_count === 1 ? "" : "s"} attached
            </Text>
          ) : null}
          {readiness.extension_preview?.allowed ? (
            <Text style={[styles.briefMeta, { color: c.textMuted }]}>
              Quick extend available · +10 min from $
              {(readiness.extension_preview.amount ?? 0).toFixed(0)}
            </Text>
          ) : null}
          {(readiness.clips ?? []).slice(0, 3).map((clip) => (
            <View key={clip._id} style={styles.clipRow}>
              <ClipThumbnailImage
                clip={clip}
                width={36}
                height={36}
                borderRadius={radii.sm}
                resizeMode="cover"
              />
              <Text style={[styles.clipTitle, { color: c.text }]} numberOfLines={1}>
                {clip.title}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.statsGrid}>
        <View style={[styles.statCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
          <View style={styles.statHeader}>
            <Icon name="mic-outline" size={14} color={c.brandNavy} />
            <Text style={[styles.statLabel, { color: c.textMuted }]}>
              {t("precall.micLabel")}
            </Text>
          </View>
          <View style={styles.micMeterRow}>
            {[0, 1, 2, 3, 4].map((i) => {
              const activeBars = micOn && stream ? 4 : 0;
              return (
                <View
                  key={i}
                  style={[
                    styles.micBar,
                    {
                      backgroundColor:
                        i < 3
                          ? c.success
                          : i < 4
                            ? c.warning
                            : c.error,
                      opacity: i <= activeBars ? 0.9 : 0.12,
                    },
                  ]}
                />
              );
            })}
          </View>
          <Text style={[styles.statHint, { color: c.textMuted }]}>
            {micOn && stream
              ? t("precall.micHintOn")
              : t("precall.micHintOff")}
          </Text>
        </View>

        <View style={[styles.statCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
          <View style={styles.statHeader}>
            <Icon name="wifi-outline" size={14} color={c.brandNavy} />
            <Text style={[styles.statLabel, { color: c.textMuted }]}>
              {t("precall.netLabel")}
            </Text>
            <Pressable
              onPress={() => void runNetworkProbe()}
              hitSlop={6}
              accessibilityLabel="Retest"
            >
              <Icon name="refresh-outline" size={14} color={c.textMuted} />
            </Pressable>
          </View>
          <View style={styles.netPill}>
            <View
              style={[styles.netDot, { backgroundColor: networkColor }]}
            />
            <Text style={[styles.netLabel, { color: c.text }]}>
              {network.loading ? t("precall.netChecking") : networkLabel}
            </Text>
          </View>
          <Text style={[styles.statHint, { color: c.textMuted }]}>
            {network.rttMs != null
              ? t("precall.netDetail", {
                  rtt: network.rttMs,
                  mbps:
                    network.mbps != null
                      ? network.mbps.toFixed(1)
                      : "—",
                })
              : t("precall.netDetailUnknown")}
          </Text>
        </View>
      </View>

      <View style={[styles.blurRow, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
        <Icon name="volume-high-outline" size={16} color={c.brandNavy} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.blurTitle, { color: c.text }]}>Audio device</Text>
          <Text style={[styles.blurSub, { color: c.textMuted }]}>
            {audioRoute.routeLabel}
            {audioRoute.hasBluetooth ? " (Bluetooth connected)" : ""}
          </Text>
        </View>
        <Pressable
          onPress={audioRoute.toggleAudioRoute}
          style={[styles.routeBtn, { borderColor: c.border }]}
          accessibilityRole="button"
          accessibilityLabel="Switch audio route"
        >
          <Text style={[styles.routeBtnText, { color: c.brandNavy }]}>Switch</Text>
        </Pressable>
      </View>

      {network.quality === "weak" && !network.loading ? (
        <View
          style={[
            styles.slotBanner,
            {
              backgroundColor: c.warning + "22",
              borderColor: c.warning,
            },
          ]}
        >
          <Icon name="warning-outline" size={18} color={c.warning} />
          <Text style={[styles.slotBannerText, { color: c.warning }]}>
            Weak connection detected. You can join audio-only — video may pause automatically to save data.
          </Text>
        </View>
      ) : null}

      <View style={[styles.blurRow, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
        <Icon name="headset-outline" size={16} color={c.brandNavy} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.blurTitle, { color: c.text }]}>Join audio-only</Text>
          <Text style={[styles.blurSub, { color: c.textMuted }]}>
            Start with camera off to use less data. You can turn video on later when your network improves.
          </Text>
        </View>
        <Switch
          value={joinAudioOnly}
          onValueChange={(v) => {
            setJoinAudioOnly(v);
            void persistJoinAudioOnly(v);
          }}
          trackColor={{ false: c.surfaceMuted, true: c.brandAccent }}
          thumbColor={meetingTheme.white}
          ios_backgroundColor={c.surfaceMuted}
        />
      </View>

      {serverJoinBlocked && serverJoinMessage ? (
        <View
          style={[
            styles.slotBanner,
            {
              backgroundColor: c.warning + "22",
              borderColor: c.warning,
            },
          ]}
        >
          <Icon name="time-outline" size={18} color={c.warning} />
          <Text style={[styles.slotBannerText, { color: c.warning }]}>
            {serverJoinMessage}
          </Text>
        </View>
      ) : null}

      {callSlotBlocked && callSlotMessage ? (
        <View
          style={[
            styles.slotBanner,
            {
              backgroundColor: (callSlotCanTakeOver ? c.warning : c.error) + "22",
              borderColor: callSlotCanTakeOver ? c.warning : c.error,
            },
          ]}
        >
          <Icon
            name="phone-portrait-outline"
            size={18}
            color={callSlotCanTakeOver ? c.warning : c.error}
          />
          <Text
            style={[
              styles.slotBannerText,
              { color: callSlotCanTakeOver ? c.warning : c.error },
            ]}
          >
            {callSlotMessage}
          </Text>
        </View>
      ) : null}

    </ScrollView>

      <View
        style={[styles.stickyActions, { paddingBottom: insets.bottom + 12, borderTopColor: c.border, backgroundColor: c.background }]}
        onLayout={(e) => useZizzyStore.getState().setAvoid("lobby", e.nativeEvent.layout.height + 12)}
      >
      <View style={styles.actions}>
        {callSlotBlocked && callSlotCanTakeOver ? (
          <Pressable
            onPress={() => void handleTakeoverAndJoin()}
            style={[
              styles.joinBtn,
              {
                backgroundColor: c.brandAccent,
                opacity:
                  permissionDenied || callSlotChecking || takeoverBusy ? 0.45 : 1,
              },
            ]}
            disabled={permissionDenied || callSlotChecking || takeoverBusy}
            accessibilityRole="button"
          >
            {takeoverBusy ? (
              <ActivityIndicator color={c.brandTextOn} />
            ) : (
              <Icon name="swap-horizontal" size={18} color={c.brandTextOn} />
            )}
            <Text style={[styles.joinText, { color: c.brandTextOn }]}>
              Take over on this device
            </Text>
          </Pressable>
        ) : null}
        {network.quality === "weak" && !network.loading ? (
          <Pressable
            onPress={() => handleJoin(true)}
            style={[
              styles.joinBtn,
              {
                backgroundColor: c.brandAccent,
                opacity:
                  permissionDenied || callSlotChecking || joinGateBlocked
                    ? 0.45
                    : 1,
              },
            ]}
            disabled={
              permissionDenied || callSlotChecking || joinGateBlocked
            }
            accessibilityRole="button"
          >
            <Icon name="mic" size={18} color={c.brandTextOn} />
            <Text style={[styles.joinText, { color: c.brandTextOn }]}>
              Join audio-only (recommended)
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => handleJoin(false)}
          style={[
            styles.joinBtn,
            {
              backgroundColor: c.brandNavy,
              opacity:
                permissionDenied || callSlotChecking || joinGateBlocked
                  ? 0.45
                  : 1,
            },
          ]}
          disabled={
            permissionDenied || callSlotChecking || joinGateBlocked
          }
          accessibilityRole="button"
        >
          <Icon name="videocam" size={18} color={c.brandTextOn} />
          <Text style={[styles.joinText, { color: c.brandTextOn }]}>
            {callSlotCanTakeOver && callSlotBlocked
              ? "Join without taking over"
              : t("precall.joinCta")}
          </Text>
        </Pressable>
        <Text style={[styles.legalText, { color: c.textMuted }]}>
          {t("precall.lessonId", { id: lessonId })}
        </Text>
      </View>
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      page: { flex: 1, backgroundColor: palette.background },
      shell: {
        backgroundColor: palette.background,
        paddingHorizontal: space.md,
        gap: space.sm,
      },
      stickyActions: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: space.md,
        paddingTop: space.sm,
      },
      scroll: { flex: 1, backgroundColor: palette.background },
      headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
      headerTitle: { ...typography.titleMd, fontWeight: "800" },
      headerSub: { ...typography.bodySm, marginTop: 2 },
      sessionBrief: {
        borderWidth: 1,
        borderRadius: radii.md,
        padding: space.sm,
        gap: 6,
      },
      briefTitle: { ...typography.bodyMd, fontWeight: "800" },
      briefMeta: { ...typography.caption, fontWeight: "600" },
      clipRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
      clipThumb: { width: 36, height: 36, borderRadius: 6, backgroundColor: palette.border },
      clipThumbFallback: { alignItems: "center", justifyContent: "center" },
      clipTitle: { ...typography.bodySm, flex: 1, fontWeight: "600" },
      slotBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        padding: 12,
        borderRadius: radii.md,
      },
      slotBannerText: { ...typography.bodySm, flex: 1 },
      previewWrap: {
        borderRadius: radii.lg,
        overflow: "hidden",
        position: "relative",
      },
      preview: { width: "100%", height: "100%" },
      previewPlaceholder: {
        position: "absolute",
        inset: 0 as any,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      },
      previewText: { color: meetingTheme.text, fontWeight: "700", marginTop: 6 },
      settingsLink: {
        marginTop: 10,
        borderWidth: 1,
        borderRadius: radii.pill,
        paddingHorizontal: 14,
        paddingVertical: 8,
      },
      settingsLinkText: { fontSize: 13, fontWeight: "700" },
      previewControls: {
        position: "absolute",
        bottom: 12,
        flexDirection: "row",
        gap: 10,
        alignSelf: "center",
      },
      previewToggle: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
      },
      statsGrid: { flexDirection: "row", gap: space.sm },
      statCard: {
        flex: 1,
        padding: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        gap: 8,
      },
      statHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
      statLabel: {
        fontSize: 11,
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: 0.6,
        flex: 1,
      },
      statHint: { fontSize: 10, fontWeight: "600" },
      micMeterRow: { flexDirection: "row", gap: 4, alignItems: "flex-end", height: 18 },
      micBar: { flex: 1, height: "100%", borderRadius: 2 },
      netPill: { flexDirection: "row", alignItems: "center", gap: 6 },
      netDot: { width: 10, height: 10, borderRadius: 5 },
      netLabel: { fontSize: 13, fontWeight: "700" },
      blurRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        padding: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
      },
      blurTitle: { ...typography.bodyMd, fontWeight: "700" },
      blurSub: { ...typography.caption, marginTop: 2 },
      routeBtn: {
        borderWidth: 1,
        borderRadius: radii.sm,
        paddingHorizontal: 10,
        paddingVertical: 6,
      },
      routeBtnText: { ...typography.bodySm, fontWeight: "700" },
      actions: { marginTop: "auto", gap: 6 },
      joinBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 14,
        borderRadius: radii.pill,
      },
      joinText: { fontSize: 15, fontWeight: "800" },
      legalText: { fontSize: 10, fontWeight: "600", textAlign: "center" },
    })
  );
}
