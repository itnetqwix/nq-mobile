/**
 * CallContext
 * ─────────────────────────────────────────────────────────────────────────────
 * Thin React wrapper around `NativeCallEngine`. Mirrors the web's portrait-call
 * orchestration (peer joined modal, mute/camera toggles, end call) but exposes
 * them as a hook + provider so any component in the meeting tree (UserBox,
 * ActionButtons, PeerJoinedModal, TimeRemaining …) can read/dispatch without
 * prop-drilling.
 *
 * Consumed by `NativeMeetingScreen` which constructs the engine config from
 * the route params + cached session details. The screen is the only place
 * that creates the provider — the engine instance dies with the screen.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MediaStream } from "react-native-webrtc";

import { useSocket } from "../socket/SocketContext";
import { fetchSessionJoinReadiness } from "./sessionLiveApi";
import {
  NativeCallEngine,
  type NativeCallEngineConfig,
  type NativeCallEngineEvents,
} from "./NativeCallEngine";
import { LiveKitCallEngine } from "./LiveKitCallEngine";
import type { LessonNetworkTier } from "./lessonNetworkTier";
import type { CallEngineStatus, CallParticipant, IceServer, SessionRole } from "./types";
import { isBenignWebRtcSignalingError } from "./webrtcSignalingErrors";
import { toLiveLessonUserError } from "./liveLessonUserError";

const RECOVER_CONNECTION_COOLDOWN_MS = 4_000;

export type CameraOffReason = "user" | "network" | null;

type StartArgs = {
  sessionId: string;
  fromUser: CallParticipant;
  toUser: CallParticipant;
  role: SessionRole;
  iceServers?: IceServer[];
  /** Join-readiness `media`. LiveKit has no silent P2P fallback. */
  media?: "p2p" | "livekit";
  /** Precall join audio-only — camera starts disabled. */
  startWithCameraOff?: boolean;
  /** Precall mic toggled off — start muted. */
  startWithMicOff?: boolean;
};

export type PeerJoinedEvent = {
  from_user: string;
  to_user: string;
  sessionId: string;
  peerId?: string;
  reason?: "initial" | "reconnect";
};

type CallContextValue = {
  status: CallEngineStatus;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  peer: CallParticipant | null;
  /** True once we've received an ON_CALL_JOIN from the other side. */
  peerJoined: PeerJoinedEvent | null;
  /** True once SDP + tracks have completed and we've seen a remote stream. */
  bothJoined: boolean;
  /** Partner left session room but may rejoin (socket presence). */
  partnerDisconnected: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  remoteMicMuted: boolean;
  remoteCameraOff: boolean;
  /** Why local camera is off (user toggle vs network adaptation). */
  localCameraOffReason: CameraOffReason;
  /** Best-effort reason partner video is off. */
  remoteCameraOffReason: CameraOffReason;
  /** User explicitly turned camera off — never auto-enable for network. */
  userCameraOffIntent: boolean;
  toggleMute: () => void;
  /** Force mic on (e.g. while peer/self is screen-recording the lesson). */
  ensureMicOn: () => void;
  toggleCamera: () => void;
  /** Apply encoder/resolution tier (from adaptive network hook). */
  setNetworkAdaptation: (tier: LessonNetworkTier) => void;
  /** Auto-pause camera for slow network (never touches mic). */
  setCameraPausedForNetwork: (paused: boolean) => void;
  /** Partner video off + weak quality → label as network pause. */
  markPartnerCameraNetworkPaused: (partnerWeak: boolean) => void;
  switchCamera: () => void;
  endCall: () => void;
  /** Stop local media and leave without hanging up, so the partner's call stays up. */
  leaveCall: () => void;
  /** Re-announce call presence / rebuild WebRTC after reconnect or foreground. */
  recoverConnection: () => void;
  reconnectPeer: () => void;
  /** Fetch current network stats (RTT, jitter, packet loss). */
  getNetworkStats: () => Promise<{
    rttMs: number | null;
    jitterMs: number | null;
    packetLossPct: number | null;
    iceConnectionState: string;
  }>;
  /** Imperatively dismiss the peer-joined modal. */
  acknowledgePeerJoined: () => void;
  /** Last engine error, surfaced for toasts/banners (user-facing copy only). */
  lastError: string | null;
  /** Whether Retry should show for lastError. */
  lastErrorCanRetry: boolean;
  /** Dismiss a surfaced engine error (e.g. benign WebRTC races). */
  clearLastError: () => void;
  /** Remount the media engine (LiveKit hard-fail retry). */
  retryEngine: () => void;
  /** Another device holds the slot; user can emit CALL_JOIN_TAKEOVER. */
  joinDeniedCanTakeOver: boolean;
  /** Displace the other device and re-join on this socket. */
  requestCallTakeover: () => void;
  /** LiveKit ActiveSpeakers levels (null when using stream analyser fallback). */
  speakingLevels: { local: number; remote: number } | null;
};

const noop = () => undefined;

const CallContext = createContext<CallContextValue>({
  status: "idle",
  localStream: null,
  remoteStream: null,
  peer: null,
  peerJoined: null,
  bothJoined: false,
  partnerDisconnected: false,
  micEnabled: true,
  cameraEnabled: true,
  remoteMicMuted: false,
  remoteCameraOff: false,
  localCameraOffReason: null,
  remoteCameraOffReason: null,
  userCameraOffIntent: false,
  toggleMute: noop,
  ensureMicOn: noop,
  toggleCamera: noop,
  setNetworkAdaptation: noop,
  setCameraPausedForNetwork: noop,
  markPartnerCameraNetworkPaused: noop,
  switchCamera: noop,
  endCall: noop,
  leaveCall: noop,
  recoverConnection: noop,
  reconnectPeer: noop,
  getNetworkStats: async () => ({
    rttMs: null,
    jitterMs: null,
    packetLossPct: null,
    iceConnectionState: "unknown",
  }),
  acknowledgePeerJoined: noop,
  lastError: null,
  lastErrorCanRetry: false,
  clearLastError: noop,
  retryEngine: noop,
  joinDeniedCanTakeOver: false,
  requestCallTakeover: noop,
  speakingLevels: null,
});

export function useCall(): CallContextValue {
  return useContext(CallContext);
}

type ProviderProps = StartArgs & {
  children: React.ReactNode;
  /** Called when the call ends intentionally or session ends (not temp disconnect). */
  onEnded?: () => void;
  /** Partner explicitly ended the call (ON_CLOSE). */
  onPeerLeft?: () => void;
  /** Partner disconnected from session room — may rejoin. */
  onPeerDisconnected?: () => void;
  /** Fires the first time `ON_CALL_JOIN` is received from the other side. */
  onPeerJoined?: (info: PeerJoinedEvent) => void;
  /** Another device took over this lesson slot. */
  onSlotTakenOver?: (payload: { message?: string }) => void;
};

export function CallProvider({
  children,
  onEnded,
  onPeerLeft,
  onPeerDisconnected,
  onPeerJoined: onPeerJoinedCb,
  onSlotTakenOver,
  ...startArgs
}: ProviderProps) {
  const { socket } = useSocket();
  const engineRef = useRef<NativeCallEngine | LiveKitCallEngine | null>(null);
  const partnerDisconnectedRef = useRef(false);
  const lastRecoverAtRef = useRef(0);
  const recoverInFlightRef = useRef(false);

  const [status, setStatus] = useState<CallEngineStatus>("idle");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [peerJoined, setPeerJoined] = useState<PeerJoinedEvent | null>(null);
  const [bothJoined, setBothJoined] = useState(false);
  const [partnerDisconnected, setPartnerDisconnected] = useState(false);
  const [micEnabled, setMicEnabled] = useState(!startArgs.startWithMicOff);
  const [cameraEnabled, setCameraEnabled] = useState(
    !startArgs.startWithCameraOff
  );
  const [remoteMicMuted, setRemoteMicMuted] = useState(false);
  const [remoteCameraOff, setRemoteCameraOff] = useState(false);
  const [localCameraOffReason, setLocalCameraOffReason] =
    useState<CameraOffReason>(null);
  const [remoteCameraOffReason, setRemoteCameraOffReason] =
    useState<CameraOffReason>(null);
  const [userCameraOffIntent, setUserCameraOffIntent] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastErrorCanRetry, setLastErrorCanRetry] = useState(false);

  const surfaceUserError = useCallback((raw: string | null | undefined) => {
    const mapped = toLiveLessonUserError(raw);
    setLastError(mapped.message);
    setLastErrorCanRetry(mapped.canRetry);
  }, []);
  const [joinDeniedCanTakeOver, setJoinDeniedCanTakeOver] = useState(false);
  const [engineEpoch, setEngineEpoch] = useState(0);
  const [speakingLevels, setSpeakingLevels] = useState<{
    local: number;
    remote: number;
  } | null>(null);

  partnerDisconnectedRef.current = partnerDisconnected;

  const iceServersKey = useMemo(
    () => JSON.stringify(startArgs.iceServers ?? []),
    [startArgs.iceServers]
  );

  const fromUserRef = useRef(startArgs.fromUser);
  const toUserRef = useRef(startArgs.toUser);
  fromUserRef.current = startArgs.fromUser;
  toUserRef.current = startArgs.toUser;

  const onEndedRef = useRef(onEnded);
  const onPeerLeftRef = useRef(onPeerLeft);
  const onPeerDisconnectedRef = useRef(onPeerDisconnected);
  const onPeerJoinedRef = useRef(onPeerJoinedCb);
  const onSlotTakenOverRef = useRef(onSlotTakenOver);
  const peersJoinNotifiedRef = useRef<Set<string>>(new Set());
  const bothJoinedRef = useRef(false);
  bothJoinedRef.current = bothJoined;
  onEndedRef.current = onEnded;
  onPeerLeftRef.current = onPeerLeft;
  onPeerDisconnectedRef.current = onPeerDisconnected;
  onPeerJoinedRef.current = onPeerJoinedCb;
  onSlotTakenOverRef.current = onSlotTakenOver;

  const iceServersRef = useRef(startArgs.iceServers);
  iceServersRef.current = startArgs.iceServers;

  const stableArgs = useMemo<NativeCallEngineConfig | null>(() => {
    const fromUser = fromUserRef.current;
    const toUser = toUserRef.current;
    if (!socket || !startArgs.sessionId || !fromUser?._id || !toUser?._id) {
      return null;
    }
    return {
      socket,
      sessionId: startArgs.sessionId,
      fromUser,
      toUser,
      role: startArgs.role,
      iceServers: iceServersRef.current,
      startWithCameraOff: startArgs.startWithCameraOff,
      startWithMicOff: startArgs.startWithMicOff,
    };
  }, [
    socket,
    startArgs.sessionId,
    startArgs.fromUser?._id,
    startArgs.toUser?._id,
    startArgs.role,
    startArgs.startWithCameraOff,
    startArgs.startWithMicOff,
    startArgs.media,
  ]);

  useEffect(() => {
    const servers = startArgs.iceServers;
    const engine = engineRef.current;
    if (!engine || !servers?.length) return;
    engine.updateIceServers(servers);
  }, [iceServersKey, startArgs.iceServers]);

  useEffect(() => {
    if (!stableArgs) return;
    let active = true;

    const events: NativeCallEngineEvents = {
      onLocalStream: (stream) => active && setLocalStream(stream),
      onRemoteStream: (stream) => {
        if (!active) return;
        // Keep the last remote MediaStream across PC rebuild / track churn so
        // RTCView does not flash blank → connecting loader mid-lesson.
        if (!stream) return;
        setRemoteStream(stream);
        // Remote media arrived: ensure stale "camera off" / "muted" flags
        // from previous reconnect phases do not keep the UI on avatar fallback.
        setRemoteCameraOff(false);
        setRemoteMicMuted(false);
        setPartnerDisconnected(false);
        setBothJoined(true);
      },
      onStatus: (s) => active && setStatus(s),
      onPeerJoined: (info) => {
        if (!active) return;
        const peerKey = String(info.peerId ?? info.from_user ?? "");
        const isReconnect = info.reason === "reconnect";
        if (
          isReconnect ||
          bothJoinedRef.current ||
          (peerKey && peersJoinNotifiedRef.current.has(peerKey))
        ) {
          setPartnerDisconnected(false);
          return;
        }
        if (peerKey) peersJoinNotifiedRef.current.add(peerKey);
        setPeerJoined(info);
        setPartnerDisconnected(false);
        onPeerJoinedRef.current?.(info);
      },
      onBothJoined: () => active && setBothJoined(true),
      onRemoteMute: (isMuted) => active && setRemoteMicMuted(isMuted),
      onRemoteStopFeed: (videoOn) => {
        if (!active) return;
        setRemoteCameraOff(!videoOn);
        if (!videoOn) {
          setRemoteCameraOffReason((prev) => prev ?? "user");
        } else {
          setRemoteCameraOffReason(null);
        }
      },
      onPeerDisconnected: () => {
        if (!active) return;
        setPartnerDisconnected(true);
        onPeerDisconnectedRef.current?.();
      },
      onPeerLeft: () => {
        if (!active) return;
        onPeerLeftRef.current?.();
      },
      onClose: () => {
        if (!active) return;
        setRemoteStream(null);
        setStatus("ended");
        onEndedRef.current?.();
      },
      onError: (err) => {
        if (!active) return;
        const msg = err?.message ?? String(err);
        if (isBenignWebRtcSignalingError(msg)) return;
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn("[live-lesson] engine error", msg);
        }
        surfaceUserError(msg);
      },
      onJoinDenied: (payload) => {
        if (!active) return;
        surfaceUserError(
          payload?.message ??
            "This lesson is already active on another device."
        );
        if (payload?.canTakeOver) {
          setJoinDeniedCanTakeOver(true);
          return;
        }
        setJoinDeniedCanTakeOver(false);
        setStatus("ended");
      },
      onSlotTakenOver: (payload) => {
        if (!active) return;
        setJoinDeniedCanTakeOver(false);
        surfaceUserError(
          payload?.message ??
            "This lesson was continued on another device."
        );
        onSlotTakenOverRef.current?.({
          message: payload?.message,
        });
        setStatus("ended");
        onEndedRef.current?.();
      },
      onSpeakingLevels: (levels) => {
        if (!active) return;
        setSpeakingLevels(levels);
      },
    };
    const engine =
      startArgs.media === "livekit"
        ? new LiveKitCallEngine(stableArgs, events)
        : new NativeCallEngine(stableArgs, events);
    engineRef.current = engine;

    peersJoinNotifiedRef.current.clear();
    try {
      const { setLiveLessonCrashContext } = require("./liveLessonCrashContext");
      setLiveLessonCrashContext({
        lessonId: startArgs.sessionId,
        media: startArgs.media === "livekit" ? "livekit" : "p2p",
      });
    } catch {
      /* tests without sentry sink */
    }
    engine.start().catch((err) => {
      const msg = err?.message ?? "Failed to start call";
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.warn("[live-lesson] start failed", msg);
      }
      surfaceUserError(msg);
    });

    if (startArgs.startWithCameraOff) {
      setCameraEnabled(false);
      setUserCameraOffIntent(true);
      setLocalCameraOffReason("user");
    }
    if (startArgs.startWithMicOff) {
      setMicEnabled(false);
    }

    return () => {
      active = false;
      engineRef.current = null;
      engine.dispose();
    };
  }, [stableArgs, startArgs.media, engineEpoch, surfaceUserError]);

  const recoverConnection = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const st = engine.getStatus();
    if (st === "idle" || st === "ended" || st === "preparing") return;

    const now = Date.now();
    if (now - lastRecoverAtRef.current < RECOVER_CONNECTION_COOLDOWN_MS) return;
    if (recoverInFlightRef.current) return;

    lastRecoverAtRef.current = now;

    // LiveKit hard-fail: socket rejoin alone cannot open a room that never
    // connected — remount the engine (fresh token + connect retries).
    if (st === "failed" && startArgs.media === "livekit") {
      setLastError(null);
      setLastErrorCanRetry(false);
      setEngineEpoch((n) => n + 1);
      return;
    }

    recoverInFlightRef.current = true;

    void (async () => {
      try {
        const sessionId = startArgs.sessionId;
        if (sessionId) {
          try {
            // Bounded wait: a hung HTTP call must not hold up the rejoin (keep existing ICE on timeout).
            const readiness = await Promise.race([
              fetchSessionJoinReadiness(sessionId, { refreshIce: true }),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000)),
            ]);
            if (readiness?.iceServers?.length) {
              engine.updateIceServers(readiness.iceServers as IceServer[]);
            }
          } catch {
            /* keep existing ICE */
          }
        }

        const currentSt = engine.getStatus();
        if (currentSt === "idle" || currentSt === "ended" || currentSt === "preparing") {
          return;
        }
        if (currentSt === "failed" && startArgs.media === "livekit") {
          setLastError(null);
          setLastErrorCanRetry(false);
          setEngineEpoch((n) => n + 1);
          return;
        }
        if (currentSt === "reconnecting" || partnerDisconnectedRef.current) {
          engine.reconnectPeer();
        } else {
          engine.rejoinSignal();
        }
      } finally {
        recoverInFlightRef.current = false;
      }
    })();
  }, [startArgs.sessionId, startArgs.media]);

  /** Re-announce call presence when the socket reconnects mid-lesson (web parity). */
  useEffect(() => {
    if (!socket) return;

    const recoverCallOnSocket = () => {
      recoverConnection();
      if (socket.connected && startArgs.sessionId) {
        socket.emit("LESSON_STATE_REQUEST", { sessionId: startArgs.sessionId });
      }
    };
    socket.on("connect", recoverCallOnSocket);
    socket.on("reconnect", recoverCallOnSocket);
    return () => {
      socket.off("connect", recoverCallOnSocket);
      socket.off("reconnect", recoverCallOnSocket);
    };
  }, [socket, startArgs.sessionId, recoverConnection]);

  const toggleMute = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !micEnabled;
    engine.setMicEnabled(next);
    setMicEnabled(next);
  }, [micEnabled]);

  const ensureMicOn = useCallback(() => {
    if (micEnabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMicEnabled(true);
    setMicEnabled(true);
  }, [micEnabled]);

  const toggleCamera = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !cameraEnabled;
    engine.setCameraEnabled(next);
    setCameraEnabled(next);
    if (!next) {
      setUserCameraOffIntent(true);
      setLocalCameraOffReason("user");
    } else {
      setUserCameraOffIntent(false);
      setLocalCameraOffReason(null);
    }
  }, [cameraEnabled]);

  const setCameraPausedForNetwork = useCallback((paused: boolean) => {
    const engine = engineRef.current;
    if (!engine || userCameraOffIntent) return;
    if (paused && cameraEnabled) {
      engine.setCameraEnabled(false);
      setCameraEnabled(false);
      setLocalCameraOffReason("network");
      return;
    }
    /**
     * When network improves, restore video if (and only if) we were paused by
     * the adaptive network layer. This prevents "video keeps turning off" UX
     * where the app never brings it back.
     */
    if (!paused && !cameraEnabled && localCameraOffReason === "network") {
      engine.setCameraEnabled(true);
      setCameraEnabled(true);
      setLocalCameraOffReason(null);
    }
  }, [cameraEnabled, userCameraOffIntent, localCameraOffReason]);

  const setNetworkAdaptation = useCallback((tier: LessonNetworkTier) => {
    engineRef.current?.setNetworkAdaptation(tier);
  }, []);

  const markPartnerCameraNetworkPaused = useCallback((weak: boolean) => {
    if (!remoteCameraOff) {
      setRemoteCameraOffReason(null);
      return;
    }
    if (weak) setRemoteCameraOffReason("network");
  }, [remoteCameraOff]);

  const switchCamera = useCallback(() => {
    engineRef.current?.switchCamera();
  }, []);

  const endCall = useCallback(() => {
    engineRef.current?.endCall();
  }, []);

  const leaveCall = useCallback(() => {
    engineRef.current?.dispose();
    setRemoteStream(null);
    setStatus("ended");
  }, []);

  const reconnectPeer = useCallback(() => {
    engineRef.current?.reconnectPeer();
  }, []);

  /**
   * Coalesce overlapping getStats pollers (quality pill / adaptive / degradation /
   * reporters) into one native sample every ~1.5s.
   */
  const statsCacheRef = useRef<{
    at: number;
    value: {
      rttMs: number | null;
      jitterMs: number | null;
      packetLossPct: number | null;
      iceConnectionState: string;
      usingRelay: boolean;
    } | null;
    inflight: Promise<{
      rttMs: number | null;
      jitterMs: number | null;
      packetLossPct: number | null;
      iceConnectionState: string;
      usingRelay: boolean;
    }> | null;
  }>({ at: 0, value: null, inflight: null });

  const getNetworkStats = useCallback(async () => {
    const empty = {
      rttMs: null as number | null,
      jitterMs: null as number | null,
      packetLossPct: null as number | null,
      iceConnectionState: "unknown",
      usingRelay: false,
    };
    const now = Date.now();
    const cached = statsCacheRef.current;
    if (cached.value && now - cached.at < 1_500) {
      return cached.value;
    }
    if (cached.inflight) return cached.inflight;

    const inflight = (async () => {
      try {
        return (
          (await engineRef.current?.getRealtimeNetworkStats()) ?? empty
        );
      } finally {
        /* cleared below after await */
      }
    })().then((value) => {
      statsCacheRef.current = { at: Date.now(), value, inflight: null };
      try {
        const { setLiveLessonCrashContext } = require("./liveLessonCrashContext");
        setLiveLessonCrashContext({
          pcGeneration: engineRef.current?.getPcGeneration?.() ?? undefined,
        });
      } catch {
        /* crash tags are best-effort */
      }
      return value;
    });
    statsCacheRef.current.inflight = inflight;
    return inflight;
  }, []);

  const acknowledgePeerJoined = useCallback(() => setPeerJoined(null), []);

  const clearLastError = useCallback(() => {
    setLastError(null);
    setLastErrorCanRetry(false);
  }, []);

  const retryEngine = useCallback(() => {
    setLastError(null);
    setLastErrorCanRetry(false);
    setEngineEpoch((n) => n + 1);
  }, []);

  const requestCallTakeover = useCallback(() => {
    setJoinDeniedCanTakeOver(false);
    setLastError(null);
    setLastErrorCanRetry(false);
    engineRef.current?.requestTakeover();
  }, []);

  const value = useMemo<CallContextValue>(
    () => ({
      status,
      localStream,
      remoteStream,
      peer: startArgs.toUser,
      peerJoined,
      bothJoined,
      partnerDisconnected,
      micEnabled,
      cameraEnabled,
      remoteMicMuted,
      remoteCameraOff,
      localCameraOffReason,
      remoteCameraOffReason,
      userCameraOffIntent,
      toggleMute,
      ensureMicOn,
      toggleCamera,
      switchCamera,
      endCall,
      leaveCall,
      recoverConnection,
      reconnectPeer,
      getNetworkStats,
      setNetworkAdaptation,
      setCameraPausedForNetwork,
      markPartnerCameraNetworkPaused,
      acknowledgePeerJoined,
      lastError,
      lastErrorCanRetry,
      clearLastError,
      retryEngine,
      joinDeniedCanTakeOver,
      requestCallTakeover,
      speakingLevels,
    }),
    [
      status,
      localStream,
      remoteStream,
      startArgs.toUser,
      peerJoined,
      bothJoined,
      partnerDisconnected,
      micEnabled,
      cameraEnabled,
      remoteMicMuted,
      remoteCameraOff,
      localCameraOffReason,
      remoteCameraOffReason,
      userCameraOffIntent,
      toggleMute,
      ensureMicOn,
      toggleCamera,
      switchCamera,
      endCall,
      leaveCall,
      recoverConnection,
      reconnectPeer,
      getNetworkStats,
      setNetworkAdaptation,
      setCameraPausedForNetwork,
      markPartnerCameraNetworkPaused,
      acknowledgePeerJoined,
      lastError,
      lastErrorCanRetry,
      clearLastError,
      retryEngine,
      joinDeniedCanTakeOver,
      requestCallTakeover,
      speakingLevels,
    ]
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
