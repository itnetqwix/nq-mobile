/**
 * NativeCallEngine
 * ─────────────────────────────────────────────────────────────────────────────
 * React-Native port of the web `app/components/video/callEngine.js` semantics
 * using `react-native-webrtc` (plain libwebrtc, no PeerJS).
 *
 * Mobile-to-mobile interop is fully native via this engine. Mobile-to-web is
 * **not** native because the web side uses PeerJS for SDP/ICE — for those mixed
 * calls the WebView fallback path (`MeetingScreen`) is used. The plan documents
 * this trade-off: the feature flag in `RootNavigator` decides which screen
 * mounts.
 *
 * Wire shape parity is critical even though we don't talk PeerJS: every emit
 * carries `userInfo: { from_user, to_user, sessionId, peerId }` so the backend's
 * MemCache routing (`nq-backend-main/src/modules/socket/socket.service.ts`)
 * still routes the events correctly to the right peer.
 */

import { shouldRetryDroppedReconnect } from "./reconnectRetryPolicy";
import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  MediaStream,
  mediaDevices,
  type MediaStreamTrack,
} from "react-native-webrtc";
import type { Socket } from "socket.io-client";
import InCallManager from "react-native-incall-manager";
import NetInfo from "@react-native-community/netinfo";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { CALL_EVENTS } from "./callEvents";
import { peerJoinAction } from "./rejoinHandshake";
import { reportOpsEvent } from "../ops/opsEventsApi";
import { getClientSnapshot } from "../ops/clientSnapshot";
import { track } from "../../lib/analytics";
import { buildIceConfig, DEFAULT_ICE_SERVERS, sanitizeIceServers } from "./iceServers";
import { isWebRTCModuleLinked } from "./nativeCallAvailability";
import { isSameTransportOffer } from "./sdpTransport";
import {
  LESSON_NETWORK_TIER_CONFIG,
  type LessonNetworkTier,
} from "./lessonNetworkTier";
import { isBenignWebRtcSignalingError } from "./webrtcSignalingErrors";
import {
  intervalPacketLossPct,
  parseWebRtcStatsReport,
  type InboundCounters,
} from "./callQualityUtils";
import { setLiveLessonCrashContext, sampleHeapBreadcrumb } from "./liveLessonCrashContext";
import type {
  CallEngineStatus,
  CallParticipant,
  IceServer,
  SessionRole,
} from "./types";

export type NativeCallEngineConfig = {
  socket: Socket;
  sessionId: string;
  fromUser: CallParticipant;
  toUser: CallParticipant;
  role: SessionRole;
  /** Optional TURN credentials from `POST /common/start-meeting`. */
  iceServers?: IceServer[];
  /** Whether to default to speakerphone (true for video lessons). */
  speakerphoneOn?: boolean;
  /** Precall "join audio-only" — start with camera disabled. */
  startWithCameraOff?: boolean;
  /** Precall mic off — start muted. */
  startWithMicOff?: boolean;
};

export type NativeCallEngineEvents = {
  /** Local camera/mic stream once getUserMedia resolves. */
  onLocalStream?: (stream: MediaStream) => void;
  /** Remote stream once an ontrack fires from the peer connection. */
  onRemoteStream?: (stream: MediaStream | null) => void;
  /** Lifecycle status change. */
  onStatus?: (status: CallEngineStatus) => void;
  /** Peer (the other party) announced they joined. Used to surface the
   *  "X joined the meeting" modal mirroring web `showPartnerJoinedPrompt`. */
  onPeerJoined?: (info: {
    from_user: string;
    to_user: string;
    sessionId: string;
    peerId?: string;
    reason?: "initial" | "reconnect";
  }) => void;
  /** Backend says both sides are in the room; safe to drive the lesson timer. */
  onBothJoined?: () => void;
  /** Remote toggled their mic. */
  onRemoteMute?: (isMuted: boolean) => void;
  /** Remote toggled their camera (feedStatus true = video on). */
  onRemoteStopFeed?: (videoOn: boolean) => void;
  /** Engine has hung up locally or remotely. */
  onClose?: () => void;
  /** Partner left the session room (may rejoin) — stay in meeting UI. */
  onPeerDisconnected?: () => void;
  /** Partner explicitly ended the call or session ended. */
  onPeerLeft?: () => void;
  /** Non-fatal warning. */
  onError?: (err: Error) => void;
  /** Server rejected join — lesson active on another device. */
  onJoinDenied?: (payload: {
    sessionId?: string;
    reason?: string;
    message?: string;
    canTakeOver?: boolean;
  }) => void;
  /** Another device took over this session. */
  onSlotTakenOver?: (payload: { sessionId?: string; message?: string }) => void;
  /** Meet-style speaking levels 0–1 (LiveKit ActiveSpeakers; optional on P2P). */
  onSpeakingLevels?: (levels: { local: number; remote: number }) => void;
};

const log = (...args: any[]) => {
  // eslint-disable-next-line no-console
  console.log("[NativeCallEngine]", ...args);
};

export class NativeCallEngine {
  private socket: Socket;
  private sessionId: string;
  private joinTracked = false;
  private fromUser: CallParticipant;
  private toUser: CallParticipant;
  private role: SessionRole;
  private iceServers?: IceServer[];
  private speakerphoneOn: boolean;
  private events: NativeCallEngineEvents;

  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private remoteTrackIds = new Set<string>();
  private connectionState: string = "new";
  /**
   * Stable id we attach to every emit so the backend logs it as `peerId`. We
   * never *dial* it (no PeerJS), but logs are easier to grep when both clients
   * carry a unique handle.
   */
  private peerId: string;
  private status: CallEngineStatus = "idle";
  /** Start of the current `reconnecting` spell; null while not reconnecting. */
  private reconnectStartedAt: number | null = null;
  private lastReconnectEndedAt: number | null = null;
  private reconnectTrigger = "unknown";
  private reconnectCount = 0;
  /** Windows the non-offerer has already waited for the offerer's ICE restart. */
  private passiveIceRecoveryRounds = 0;
  private callStartedAt: number | null = null;
  /** Last measured WebRTC round-trip time, seconds. */
  private lastRttSec: number | null = null;
  private bothJoinedFired = false;
  private remoteJoined = false;
  private pendingRemoteIce: RTCIceCandidateInit[] = [];
  private pendingRemoteOffer: RTCSessionDescriptionInit | null = null;
  private socketBindings: Array<() => void> = [];
  private pendingConnectHandlers = new Set<() => void>();
  private disposed = false;
  private offerInFlight = false;
  private lastHandledJoinPeerId: string | null = null;
  private lastHandledJoinGeneration = 0;
  private joinGeneration = 0;
  private networkTier: LessonNetworkTier = "normal";
  private startWithCameraOff = false;
  private startWithMicOff = false;
  private iceDisconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Extra `disconnected` windows before a full PC rebuild (self-heal first). */
  private iceDisconnectGraceRounds = 0;
  private usingRelay = false;
  /** Explicit End / remote end — do not announce a rejoinable leave. */
  private suppressLeaveNotice = false;
  /**
   * Bumped on every PC close/rebuild. Async SDP/ICE/track callbacks ignore stale gens.
   * ponytail: one in-flight rebuild + min gap — overlapping recoveries crashed RN WebRTC.
   */
  private pcGeneration = 0;
  private rebuildInFlight = false;
  private lastRebuildAt = 0;
  private static readonly MIN_REBUILD_GAP_MS = 4_000;
  /**
   * ponytail: rolling-window cap on PC rebuilds — 21 rebuilds in 8 min preceded an iOS crash.
   * Past the cap we only ICE-restart and stay "reconnecting"; upgrade path is exponential backoff.
   */
  private static readonly REBUILD_BUDGET = 3;
  private static readonly REBUILD_WINDOW_MS = 60_000;
  private rebuildTimestamps: number[] = [];
  private deferredRebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private lastInboundCounters: { gen: number; counters: InboundCounters } | null = null;

  constructor(cfg: NativeCallEngineConfig, events: NativeCallEngineEvents = {}) {
    this.socket = cfg.socket;
    this.sessionId = cfg.sessionId;
    this.fromUser = cfg.fromUser;
    this.toUser = cfg.toUser;
    this.role = cfg.role;
    this.iceServers = cfg.iceServers;
    this.speakerphoneOn = cfg.speakerphoneOn ?? true;
    this.startWithCameraOff = !!cfg.startWithCameraOff;
    this.startWithMicOff = !!cfg.startWithMicOff;
    this.events = events;
    this.peerId = `${cfg.fromUser._id}_${cfg.sessionId}_${Date.now()}_${Math.random()
      .toString(36)
      .substring(2, 9)}`;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  async start(): Promise<void> {
    if (this.disposed) throw new Error("Engine already disposed");
    if (!isWebRTCModuleLinked()) {
      throw new Error(
        "Native video calling is unavailable in this build. Reinstall the NetQwix app from TestFlight or the store."
      );
    }
    this.callStartedAt = Date.now();
    this.setStatus("preparing");
    const joinT0 = __DEV__ ? performance.now() : 0;

    try {
      this.attachAudioRouting();
      if (this.socketBindings.length === 0) {
        this.attachSocketHandlers();
      }
      await this.acquireLocalStream(this.networkTier);
      if (this.disposed) return;
      if (this.startWithCameraOff) {
        this.setCameraEnabled(false);
      }
      if (this.startWithMicOff) {
        this.setMicEnabled(false);
      }
      this.buildPeerConnection();
      if (this.pendingRemoteOffer) {
        const offer = this.pendingRemoteOffer;
        this.pendingRemoteOffer = null;
        void this.applyRemoteOffer(offer);
      }
      this.emitJoin();
      if (this.socket.connected) {
        void this.emitClientDiagnostics();
      } else {
        // Used to be dropped silently when the socket was still connecting.
        this.queueConnectHandler(() => void this.emitClientDiagnostics());
      }
      this.setStatus("joining");
      if (__DEV__ && joinT0 > 0) {
        console.info(
          `[NativeCallEngine] local stream ready in ${Math.round(performance.now() - joinT0)}ms`
        );
      }
    } catch (err) {
      this.emitLessonAction("stream_local_fail", {
        error: err instanceof Error ? err.message : String(err),
      });
      this.events.onError?.(err as Error);
      this.setStatus("failed");
      throw err;
    }
  }

  /** Toggle the local microphone. Emits MUTE_ME so the remote UI updates. */
  setMicEnabled(enabled: boolean): boolean {
    if (!this.localStream) return false;
    this.localStream.getAudioTracks().forEach((t: MediaStreamTrack) => {
      t.enabled = enabled;
    });
    const isMuted = !enabled;
    this.socket.emit(CALL_EVENTS.MUTE_ME, {
      isMuted,
      muteStatus: isMuted,
      userInfo: this.buildUserInfo(),
    });
    return enabled;
  }

  /** Toggle the local camera. Emits STOP_FEED so the remote UI hides the tile. */
  setCameraEnabled(enabled: boolean): boolean {
    if (!this.localStream) return false;
    this.localStream.getVideoTracks().forEach((t: MediaStreamTrack) => {
      t.enabled = enabled;
    });
    this.socket.emit(CALL_EVENTS.STOP_FEED, {
      feedStatus: enabled,
      userInfo: this.buildUserInfo(),
    });
    return enabled;
  }

  /**
   * Swap between the front and rear cameras. `react-native-webrtc` exposes a
   * non-standard `_switchCamera()` method on the live video track.
   */
  /** Apply Meet-style encoder / resolution limits for the current network tier. */
  setNetworkAdaptation(tier: LessonNetworkTier): void {
    if (this.disposed) return;
    this.networkTier = tier;
    void this.applyVideoAdaptation(tier);
  }

  getNetworkTier(): LessonNetworkTier {
    return this.networkTier;
  }

  isUsingRelay(): boolean {
    return this.usingRelay;
  }

  switchCamera(): void {
    if (!this.localStream) return;
    const track = this.localStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { _switchCamera?: () => void })
      | undefined;
    try {
      track?._switchCamera?.();
    } catch (err) {
      this.events.onError?.(err as Error);
    }
  }

  /**
   * End the call locally — close the peer connection, tracks, and tell the
   * other side via the same `close` socket event the web emits.
   */
  endCall(): void {
    if (this.disposed) return;
    this.suppressLeaveNotice = true;
    try {
      this.socket.emit(CALL_EVENTS.ON_CLOSE, {
        userInfo: this.buildUserInfo(),
      });
    } catch {
      /* socket may already be gone */
    }
    this.dispose();
    this.events.onClose?.();
  }

  /**
   * Tear down all native resources. Idempotent.
   * Leaving the meeting (not End) tells the partner to expect a rejoin.
   */
  dispose(): void {
    if (this.disposed) return;
    if (!this.suppressLeaveNotice) {
      try {
        this.socket.emit(CALL_EVENTS.ON_CALL_LEAVE, {
          sessionId: this.sessionId,
          userId: this.fromUser._id,
        });
      } catch {
        /* socket may already be gone */
      }
    }
    this.disposed = true;
    this.setStatus("ended");
    this.clearIceDisconnectTimer();
    if (this.deferredRebuildTimer) {
      clearTimeout(this.deferredRebuildTimer);
      this.deferredRebuildTimer = null;
    }

    this.socketBindings.forEach((off) => off());
    this.socketBindings = [];
    for (const handler of this.pendingConnectHandlers) {
      this.socket.off("connect", handler);
    }
    this.pendingConnectHandlers.clear();

    this.pcGeneration += 1;
    this.detachAndClosePc(this.pc);
    this.pc = null;

    try {
      this.localStream?.getTracks().forEach((t: MediaStreamTrack) => {
        (t as { onended?: null }).onended = null;
        t.stop();
      });
    } catch {
      /* noop */
    }
    this.localStream = null;
    this.clearRemoteStream();

    try {
      InCallManager.stop();
    } catch {
      /* noop */
    }
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private attachAudioRouting() {
    try {
      InCallManager.start({ media: "video" });
      InCallManager.setSpeakerphoneOn(this.speakerphoneOn);
      InCallManager.setKeepScreenOn(true);
    } catch (err) {
      log("InCallManager start failed", err);
    }
  }

  private videoConstraintsForTier(tier: LessonNetworkTier) {
    const cfg = LESSON_NETWORK_TIER_CONFIG[tier];
    return {
      facingMode: "user" as const,
      width: { ideal: cfg.videoWidth },
      height: { ideal: cfg.videoHeight },
      frameRate: { ideal: cfg.maxFps, max: cfg.maxFps },
    };
  }

  private async acquireLocalStream(tier: LessonNetworkTier = "normal") {
    let stream: MediaStream;
    const meetLikeAudio = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    } as unknown as boolean;
    try {
      stream = (await mediaDevices.getUserMedia({
        audio: meetLikeAudio,
        video: this.videoConstraintsForTier(tier),
      })) as unknown as MediaStream;
    } catch {
      // Some RN WebRTC builds reject nested audio constraints — fall back.
      stream = (await mediaDevices.getUserMedia({
        audio: true,
        video: this.videoConstraintsForTier(tier),
      })) as unknown as MediaStream;
    }
    if (this.disposed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.localStream = stream;
    this.events.onLocalStream?.(stream);
    this.emitLessonAction("stream_local_ok", {
      hasVideo: stream.getVideoTracks().length > 0,
      hasAudio: stream.getAudioTracks().length > 0,
    });
  }

  private async applyVideoAdaptation(tier: LessonNetworkTier) {
    const cfg = LESSON_NETWORK_TIER_CONFIG[tier];
    const track = this.localStream?.getVideoTracks()[0] as
      | (MediaStreamTrack & {
          applyConstraints?: (c: object) => Promise<void>;
        })
      | undefined;
    if (track?.applyConstraints) {
      try {
        await track.applyConstraints(this.videoConstraintsForTier(tier));
      } catch (err) {
        log("applyConstraints failed", err);
      }
    }
    await this.applySenderBitrateCap(cfg.maxVideoBitrate);
  }

  private async applySenderBitrateCap(maxBitrate: number) {
    const pc = this.pc as RTCPeerConnection | null;
    if (!pc?.getSenders || this.disposed || this.rebuildInFlight) return;
    if (
      (pc as any).connectionState === "closed" ||
      (pc as any).signalingState === "closed"
    ) {
      return;
    }
    try {
      const senders = pc.getSenders();
      const videoSender = senders.find((s) => s.track?.kind === "video");
      if (!videoSender?.getParameters || !videoSender.setParameters) return;
      const params = videoSender.getParameters();
      if (!params.encodings?.length) {
        params.encodings = [{ active: true }];
      }
      params.encodings = params.encodings.map((enc, i) => {
        if (maxBitrate <= 0 || i !== 0) return enc;
        return { ...enc, maxBitrate };
      });
      await videoSender.setParameters(params);
    } catch (err) {
      log("setParameters bitrate failed", err);
    }
  }

  private clearIceDisconnectTimer() {
    if (this.iceDisconnectTimer) {
      clearTimeout(this.iceDisconnectTimer);
      this.iceDisconnectTimer = null;
    }
  }

  /**
   * Memory a few seconds after a rebuild has settled, to pair with the `pc_rebuild` /
   * `pc_renegotiate` sample taken just before it: the difference is what one rebuild
   * costs. Skipped if another rebuild or dispose happens first.
   */
  private sampleAfterRebuild(kind: string): void {
    const gen = this.pcGeneration;
    setTimeout(() => {
      if (this.disposed || this.pcGeneration !== gen) return;
      sampleHeapBreadcrumb(`${kind}_settled`, { pcGeneration: gen });
    }, 4_000);
  }

  /** Null event handlers then close — prevents stale PC callbacks after rebuild. */
  private detachAndClosePc(pc: RTCPeerConnection | null) {
    if (!pc) return;
    try {
      (pc as any).ontrack = null;
      (pc as any).onicecandidate = null;
      (pc as any).onconnectionstatechange = null;
      (pc as any).oniceconnectionstatechange = null;
    } catch {
      /* noop */
    }
    try {
      pc.close();
    } catch {
      /* noop */
    }
  }

  /** Restart ICE and explicitly renegotiate; `restartIce()` alone can stall on native iOS. */
  private async tryIceRestart(): Promise<boolean> {
    const pc = this.pc;
    if (!pc || this.disposed || this.rebuildInFlight || this.offerInFlight) return false;
    if (pc.connectionState === "closed" || pc.signalingState === "closed") {
      return false;
    }
    const gen = this.pcGeneration;
    this.offerInFlight = true;
    try {
      const offer = await pc.createOffer({ iceRestart: true });
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return false;
      await pc.setLocalDescription(offer);
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return false;
      this.socket.emit(CALL_EVENTS.ON_OFFER, {
        offer,
        userInfo: this.buildUserInfo(),
      });
      log("ICE restart offer sent");
      return true;
    } catch (err) {
      if (this.pc === pc && this.pcGeneration === gen) {
        log("ICE restart failed", err);
      }
      return false;
    } finally {
      this.offerInFlight = false;
    }
  }

  /**
   * If ICE/DTLS is up and the partner's video is flowing, the "reconnecting"
   * status is stale: restore `connected` and report that nothing needs fixing.
   */
  healIfConnected(): boolean {
    const pc = this.pc as any;
    if (this.disposed || !pc || !this.remoteJoined) return false;
    const ice = pc.iceConnectionState as string | undefined;
    const iceUp = ice === "connected" || ice === "completed";
    const hasLiveVideo = (this.remoteStream?.getVideoTracks() ?? []).some(
      (t) => t.readyState !== "ended"
    );
    if (pc.connectionState !== "connected" || !iceUp || !hasLiveVideo) return false;
    if (this.status === "reconnecting") this.setStatus("connected");
    return true;
  }

  private scheduleIceRecovery() {
    this.clearIceDisconnectTimer();
    const ms = LESSON_NETWORK_TIER_CONFIG[this.networkTier].iceRecoveryMs;
    this.iceDisconnectTimer = setTimeout(async () => {
      this.iceDisconnectTimer = null;
      const ice = (this.pc as any)?.iceConnectionState as string | undefined;
      if (
        !this.disposed &&
        (ice === "disconnected" || ice === "failed")
      ) {
        // Only the designated offerer restarts ICE. Both phones sit on the same
        // wifi and notice the blip together; two simultaneous restart offers
        // collide (glare) and force a full rebuild. The other phone waits one
        // more window for that offer before giving up and rebuilding.
        if (!this.shouldInitiateOffer() && this.passiveIceRecoveryRounds < 1) {
          this.passiveIceRecoveryRounds += 1;
          this.scheduleIceRecovery();
          return;
        }
        // `disconnected` self-heals (20 Nov: 1–6s). Keep ICE-restarting; never
        // tear the PC down unless ICE actually `failed`.
        if (ice === "disconnected") {
          this.iceDisconnectGraceRounds += 1;
          if (this.shouldInitiateOffer()) await this.tryIceRestart();
          this.scheduleIceRecovery();
          return;
        }
        if (this.shouldInitiateOffer() && (await this.tryIceRestart())) return;
        log("ICE recovery — reconnecting peer after failed ICE");
        this.reconnectPeer("ice_timeout");
      } else if (!this.disposed && this.status === "reconnecting") {
        // Nothing wrong with ICE: a remote track ended (or the partner flapped)
        // but the connection is up and video is flowing. Nothing else flips the
        // status back, so it stayed "reconnecting" and the Rejoin prompt showed
        // after 45s on a healthy call.
        const hasLiveVideo = (this.remoteStream?.getVideoTracks() ?? []).some(
          (t) => t.readyState !== "ended"
        );
        if (
          (this.pc as any)?.connectionState === "connected" &&
          hasLiveVideo
        ) {
          this.setStatus("connected");
        }
      }
    }, ms);
  }

  private buildPeerConnection() {
    const config = buildIceConfig(this.iceServers);
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({
        iceServers: config.iceServers as any,
      });
    } catch (err) {
      log("PeerConnection init failed — retrying with STUN-only defaults", err);
      const fallback = sanitizeIceServers(DEFAULT_ICE_SERVERS);
      this.iceServers = fallback;
      try {
        pc = new RTCPeerConnection({
          iceServers: fallback as any,
        });
      } catch (retryErr) {
        const message =
          retryErr instanceof Error ? retryErr.message : "Failed to initialize PeerConnection.";
        throw new Error(`${message} Check that you are on a production/dev build with WebRTC enabled.`);
      }
    }
    this.pc = pc;
    const gen = this.pcGeneration;

    this.localStream?.getTracks().forEach((track: MediaStreamTrack) => {
      pc.addTrack(track, this.localStream as MediaStream);
    });

    /**
     * react-native-webrtc fires `ontrack` per track (often separate audio/video).
     * Merge into one persistent MediaStream so we never drop the video track when
     * the audio track arrives second.
     */
    (pc as any).ontrack = (event: any) => {
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      const track: MediaStreamTrack | undefined = event?.track;
      if (!track) return;

      if (!this.remoteStream) {
        this.remoteStream = new MediaStream();
      }

      if (!this.remoteTrackIds.has(track.id)) {
        try {
          if (this.remoteStream) {
            const sameKind = this.remoteStream
              .getTracks()
              .filter((t) => t.kind === track.kind && t.readyState === "ended");
            for (const ended of sameKind) {
              try {
                this.remoteStream.removeTrack(ended);
                this.remoteTrackIds.delete(ended.id);
              } catch {
                /* ignore */
              }
            }
          } else {
            this.remoteStream = new MediaStream();
          }
          this.remoteStream.addTrack(track);
          this.remoteTrackIds.add(track.id);
        } catch (err) {
          log("addTrack failed", err);
        }
      }

      (track as any).onended = () => {
        if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
        this.remoteTrackIds.delete(track.id);
        /**
         * If the remote video track ends while we're still in the meeting UI,
         * aggressively trigger the recovery path. Some Android devices signal
         * track end without flipping ICE to failed.
         */
        try {
          const remainingVideo = this.remoteStream?.getVideoTracks()?.filter((t) => t.readyState !== "ended") ?? [];
          try {
            this.remoteStream?.removeTrack(track);
          } catch {
            /* already detached */
          }
          if (track.kind === "video" && remainingVideo.length === 0 && !this.disposed) {
            this.events.onRemoteStream?.(this.remoteStream);
            this.noteReconnectTrigger("remote_track_ended");
            this.setStatus("reconnecting");
            this.scheduleIceRecovery();
          }
        } catch {
          /* noop */
        }
      };

      log("ontrack", {
        kind: track.kind,
        trackCount: this.remoteStream.getTracks().length,
      });

      this.events.onRemoteStream?.(this.remoteStream);

      if (this.remoteStream.getVideoTracks().length > 0) {
        if (!this.bothJoinedFired) {
          this.bothJoinedFired = true;
          this.events.onBothJoined?.();
        }
        if (this.status === "reconnecting") {
          this.setStatus("connected");
        }
      }
      this.emitLessonAction("stream_remote_ok", {
        videoTracks: this.remoteStream.getVideoTracks().length,
        audioTracks: this.remoteStream.getAudioTracks().length,
      });
    };

    (pc as any).onicecandidate = (event: any) => {
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      if (!event?.candidate) return;
      const candidate: RTCIceCandidateInit = event.candidate.toJSON
        ? event.candidate.toJSON()
        : event.candidate;
      this.socket.emit(CALL_EVENTS.ON_ICE_CANDIDATE, {
        candidate,
        userInfo: this.buildUserInfo(),
      });
    };

    (pc as any).onconnectionstatechange = () => {
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      const state = (pc as any).connectionState as string;
      this.connectionState = state;
      log("connectionState", state);
      if (state === "connected") {
        this.clearIceDisconnectTimer();
        this.passiveIceRecoveryRounds = 0;
        this.iceDisconnectGraceRounds = 0;
        this.setStatus("connected");
        this.emitLessonAction("stream_connected");
        void this.applyVideoAdaptation(this.networkTier);
      } else if (state === "connecting") this.setStatus("connecting");
      else if (state === "disconnected" || state === "failed") {
        if (state === "failed") {
          this.emitLessonAction("stream_failed", { ice: "failed" });
        }
        this.noteReconnectTrigger(`ice_${state}`);
        this.setStatus("reconnecting");
        this.scheduleIceRecovery();
      } else if (state === "closed" && !this.disposed) {
        this.noteReconnectTrigger("pc_closed");
        this.setStatus("reconnecting");
        this.scheduleIceRecovery();
      }
    };

    (pc as any).oniceconnectionstatechange = () => {
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      const ice = (pc as any).iceConnectionState as string | undefined;
      if (ice === "connected" || ice === "completed") {
        this.clearIceDisconnectTimer();
        this.passiveIceRecoveryRounds = 0;
        this.iceDisconnectGraceRounds = 0;
      } else if (ice === "disconnected" || ice === "failed") {
        this.scheduleIceRecovery();
      }
    };
  }

  private attachSocketHandlers() {
    const socket = this.socket;

    const offCallJoin = (payload: { userInfo?: any }) => {
      const ui = payload?.userInfo || {};
      if (String(ui?.from_user) !== String(this.toUser._id)) return;

      const joinPeerId =
        ui.peerId != null && String(ui.peerId).trim() !== ""
          ? String(ui.peerId).trim()
          : null;
      const joinGen =
        typeof ui.joinGeneration === "number" && Number.isFinite(ui.joinGeneration)
          ? ui.joinGeneration
          : 0;
      const action = peerJoinAction({
        reason: ui.reason,
        joinGeneration: joinGen,
        lastHandledJoinGeneration: this.lastHandledJoinGeneration,
        joinPeerId,
        lastHandledJoinPeerId: this.lastHandledJoinPeerId,
        status: this.status,
        remoteJoined: this.remoteJoined,
        hasDescription: !!(this.pc?.localDescription || this.pc?.remoteDescription),
      });
      if (action === "ignore") return;
      if (joinPeerId) this.lastHandledJoinPeerId = joinPeerId;
      if (joinGen > this.lastHandledJoinGeneration) {
        this.lastHandledJoinGeneration = joinGen;
      }

      log("ON_CALL_JOIN received from peer", ui, action);
      this.remoteJoined = true;
      if (action === "renegotiate" && this.localStream) {
        if (!this.resetPeerConnectionForRenegotiation("renegotiate")) {
          this.deferRebuild(() => {
            if (!this.resetPeerConnectionForRenegotiation("renegotiate")) return;
            if (this.shouldInitiateOffer()) void this.createAndSendOffer();
          });
        }
        // Echo so the rejoiner (fresh PC, waiting to offer) hears us.
        this.emitJoin();
      }
      this.events.onPeerJoined?.({
        from_user: ui.from_user,
        to_user: ui.to_user,
        sessionId: ui.sessionId ?? this.sessionId,
        peerId: ui.peerId,
        reason: ui.reason === "reconnect" ? "reconnect" : "initial",
      });

      /** Deterministic offerer avoids mobile↔mobile glare (both sides used to send offers). */
      if (this.shouldInitiateOffer() && this.pc && !this.pc.localDescription) {
        void this.createAndSendOffer();
      }
    };

    const onBothJoin = () => {
      if (!this.bothJoinedFired) {
        this.bothJoinedFired = true;
        this.events.onBothJoined?.();
      }
    };

    const onOffer = async (payload: any) => {
      const offer: RTCSessionDescriptionInit | undefined =
        payload?.offer ?? (payload?.type ? payload : undefined);
      if (!offer) return;
      if (!this.pc) {
        this.pendingRemoteOffer = offer;
        log("buffering remote offer until PeerConnection is ready");
        return;
      }
      await this.applyRemoteOffer(offer);
    };

    const onAnswer = async (payload: any) => {
      const answer: RTCSessionDescriptionInit | undefined =
        payload?.answer ?? (payload?.type ? payload : undefined);
      if (!answer || !this.pc) return;
      if (this.pc.signalingState !== "have-local-offer") return;
      try {
        await this.pc.setRemoteDescription(
          new RTCSessionDescription(answer as any)
        );
        await this.drainPendingIce();
      } catch (err) {
        this.emitSignalingError(err);
      }
    };

    const onIce = async (payload: any) => {
      const candidate: RTCIceCandidateInit | undefined =
        payload?.candidate ?? (payload?.sdpMid ? payload : undefined);
      if (!candidate || !this.pc) return;
      if (!this.pc.remoteDescription) {
        // Remote description not set yet — buffer.
        // Capped: a peer that never sends its offer must not grow this for the whole lesson.
        if (this.pendingRemoteIce.length >= 200) this.pendingRemoteIce.shift();
        this.pendingRemoteIce.push(candidate);
        return;
      }
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate as any));
      } catch (err) {
        // Late candidates racing a closed / renegotiating pc throw invalid-state.
        this.emitSignalingError(err, "addIceCandidate");
      }
    };

    const onMute = (payload: any) => {
      const muted =
        typeof payload?.isMuted === "boolean"
          ? payload.isMuted
          : typeof payload?.muteStatus === "boolean"
            ? payload.muteStatus
            : false;
      this.events.onRemoteMute?.(muted);
    };

    const onStopFeed = (payload: any) => {
      this.events.onRemoteStopFeed?.(!!payload?.feedStatus);
    };

    const onClose = () => {
      /** Remote peer tapped End — tear down media; partner decides via departure flow. */
      this.suppressLeaveNotice = true;
      this.events.onPeerLeft?.();
      this.dispose();
    };

    const onCallLeave = (payload: { userId?: string; sessionId?: string }) => {
      if (
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(this.sessionId)
      ) {
        return;
      }
      if (payload?.userId != null && String(payload.userId) !== String(this.toUser._id)) {
        return;
      }
      this.handlePartnerDisconnected();
    };

    const onCallEnd = () => {
      this.suppressLeaveNotice = true;
      this.events.onPeerLeft?.();
      this.events.onClose?.();
      this.dispose();
    };

    const onJoinDenied = (payload: {
      sessionId?: string;
      reason?: string;
      message?: string;
      canTakeOver?: boolean;
    }) => {
      if (
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(this.sessionId)
      ) {
        return;
      }
      log("CALL_JOIN_DENIED", payload);
      this.events.onJoinDenied?.(payload);
      if (payload?.canTakeOver) {
        return;
      }
      this.events.onError?.(
        new Error(
          payload?.message ??
            "This lesson is already active on another device."
        )
      );
      this.dispose();
    };

    const onSlotTakenOver = (payload: {
      sessionId?: string;
      message?: string;
    }) => {
      if (
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(this.sessionId)
      ) {
        return;
      }
      log("CALL_SLOT_TAKEN_OVER", payload);
      this.events.onSlotTakenOver?.(payload);
      this.events.onError?.(
        new Error(
          payload?.message ??
            "This lesson was continued on another device."
        )
      );
      this.dispose();
    };

    socket.on(CALL_EVENTS.ON_CALL_JOIN, offCallJoin);
    socket.on(CALL_EVENTS.CALL_JOIN_DENIED, onJoinDenied);
    socket.on(CALL_EVENTS.CALL_SLOT_TAKEN_OVER, onSlotTakenOver);
    socket.on(CALL_EVENTS.ON_BOTH_JOIN, onBothJoin);
    socket.on(CALL_EVENTS.ON_OFFER, onOffer);
    socket.on(CALL_EVENTS.ON_ANSWER, onAnswer);
    socket.on(CALL_EVENTS.ON_ICE_CANDIDATE, onIce);
    socket.on(CALL_EVENTS.MUTE_ME, onMute);
    socket.on(CALL_EVENTS.STOP_FEED, onStopFeed);
    socket.on(CALL_EVENTS.ON_CLOSE, onClose);
    socket.on(CALL_EVENTS.ON_CALL_LEAVE, onCallLeave);
    socket.on(CALL_EVENTS.CALL_END, onCallEnd);

    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.ON_CALL_JOIN, offCallJoin)
    );
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.CALL_JOIN_DENIED, onJoinDenied)
    );
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.CALL_SLOT_TAKEN_OVER, onSlotTakenOver)
    );
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.ON_BOTH_JOIN, onBothJoin)
    );
    this.socketBindings.push(() => socket.off(CALL_EVENTS.ON_OFFER, onOffer));
    this.socketBindings.push(() => socket.off(CALL_EVENTS.ON_ANSWER, onAnswer));
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.ON_ICE_CANDIDATE, onIce)
    );
    this.socketBindings.push(() => socket.off(CALL_EVENTS.MUTE_ME, onMute));
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.STOP_FEED, onStopFeed)
    );
    this.socketBindings.push(() => socket.off(CALL_EVENTS.ON_CLOSE, onClose));
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.ON_CALL_LEAVE, onCallLeave)
    );
    this.socketBindings.push(() => socket.off(CALL_EVENTS.CALL_END, onCallEnd));
  }

  /** Partner disconnected from session room — keep local media; allow re-offer on rejoin. */
  private handlePartnerDisconnected(): void {
    if (this.disposed) return;
    this.remoteJoined = false;
    this.remoteStream = null;
    this.remoteTrackIds.clear();
    this.pendingRemoteIce = [];
    this.pendingRemoteOffer = null;
    this.lastHandledJoinPeerId = null;
    this.events.onRemoteStream?.(null);
    this.noteReconnectTrigger("partner_left");
    this.setStatus("reconnecting");
    this.events.onPeerDisconnected?.();
  }

  private rotatePeerIdentity(): void {
    this.joinGeneration += 1;
    this.peerId = `${this.fromUser._id}_${this.sessionId}_${Date.now()}_${Math.random()
      .toString(36)
      .substring(2, 9)}`;
    this.lastHandledJoinPeerId = null;
  }

  /** Re-announce presence on socket (re)connect without tearing down WebRTC. */
  rejoinSignal(): void {
    if (this.disposed) return;
    const st = this.status;
    if (st === "idle" || st === "ended" || st === "preparing") return;
    // A rotated peerId/joinGeneration makes the partner renegotiate (full PC rebuild
    // on BOTH phones — visible as the stream pausing then reopening on both sides).
    // Socket reconnects happen far more often than real WebRTC failures (app
    // foreground resume, a brief cell/WiFi handoff) and routinely leave connectionState
    // transiently "connecting"/"disconnected"/"new" for a moment while ICE is still
    // healthy and already covered by scheduleIceRecovery's own timer. Only rotate when
    // the PC is actually gone — failed, closed, or never created.
    const pcState = (this.pc as any)?.connectionState as string | undefined;
    if (!this.pc || pcState === "failed" || pcState === "closed") {
      this.rotatePeerIdentity();
    }
    this.emitJoin();
    void this.emitClientDiagnostics();
  }

  /** Apply fresh TURN/STUN credentials before rebuilding the peer connection. */
  updateIceServers(servers?: IceServer[]): void {
    if (servers?.length) this.iceServers = servers;
  }

  /** Rebuild WebRTC after partner returns (optional — also handled on ON_CALL_JOIN). */
  reconnectPeer(trigger: string = "recover"): void {
    if (this.disposed) return;
    // Foreground, socket reconnect and network-back all call this with the
    // default trigger while the status may still say "reconnecting" for a
    // cause that already cleared. Rebuilding then tears down a working
    // connection on both phones — heal the status instead.
    if (trigger === "recover" && this.healIfConnected()) return;
    const now = Date.now();
    const retryWhenReady = () =>
      this.deferRebuild(() => {
        const st = (this.pc as any)?.connectionState as string | undefined;
        if (shouldRetryDroppedReconnect(st)) this.reconnectPeer(trigger);
      });
    if (this.rebuildInFlight) {
      log("reconnectPeer deferred — rebuild already in flight");
      retryWhenReady();
      return;
    }
    if (now - this.lastRebuildAt < NativeCallEngine.MIN_REBUILD_GAP_MS) {
      log("reconnectPeer deferred — min rebuild gap");
      retryWhenReady();
      return;
    }
    if (!this.admitRebuild(trigger)) {
      void this.tryIceRestart();
      this.noteReconnectTrigger(`${trigger}_budget`);
      this.setStatus("reconnecting");
      this.deferRebuild(() => {
        const st = (this.pc as any)?.connectionState as string | undefined;
        if (st !== "connected") this.reconnectPeer(trigger);
      });
      return;
    }
    this.rebuildInFlight = true;
    this.lastRebuildAt = now;
    this.pcGeneration += 1;
    sampleHeapBreadcrumb("pc_rebuild", { pcGeneration: this.pcGeneration, trigger });
    this.detachAndClosePc(this.pc);
    this.pc = null;
    this.clearRemoteStream();
    this.remoteTrackIds.clear();
    this.pendingRemoteIce = [];
    this.pendingRemoteOffer = null;
    this.offerInFlight = false;
    this.rotatePeerIdentity();
    this.bothJoinedFired = false;
    this.remoteJoined = false;
    try {
      if (this.localStream) {
        this.buildPeerConnection();
        void this.applyVideoAdaptation(this.networkTier);
        if (this.pendingRemoteOffer) {
          const offer = this.pendingRemoteOffer;
          this.pendingRemoteOffer = null;
          void this.applyRemoteOffer(offer);
        }
        this.emitJoin();
        this.noteReconnectTrigger(trigger);
        this.setStatus("reconnecting");
      }
    } finally {
      this.rebuildInFlight = false;
    }
    this.sampleAfterRebuild("pc_rebuild");
    /** Keep last frame visible until ontrack delivers fresh media (avoid blank partner tile). */
  }

  /** Drop a dead connection so the next join can offer/answer. Keep local media. */
  private resetPeerConnectionForRenegotiation(trigger: string): boolean {
    if (this.disposed) return false;
    const now = Date.now();
    if (this.rebuildInFlight) return false;
    if (now - this.lastRebuildAt < NativeCallEngine.MIN_REBUILD_GAP_MS) {
      log("renegotiate rebuild skipped — min rebuild gap");
      return false;
    }
    if (!this.admitRebuild(trigger)) return false;
    this.rebuildInFlight = true;
    this.lastRebuildAt = now;
    this.pcGeneration += 1;
    sampleHeapBreadcrumb("pc_renegotiate", { pcGeneration: this.pcGeneration, trigger });
    this.detachAndClosePc(this.pc);
    this.pc = null;
    this.clearRemoteStream();
    this.remoteTrackIds.clear();
    this.pendingRemoteIce = [];
    this.pendingRemoteOffer = null;
    this.offerInFlight = false;
    this.remoteStream = null;
    try {
      if (this.localStream) {
        this.buildPeerConnection();
        void this.applyVideoAdaptation(this.networkTier);
      }
      this.setStatus("connecting");
    } finally {
      this.rebuildInFlight = false;
    }
    this.sampleAfterRebuild("pc_renegotiate");
    return true;
  }

  /** Rolling-window rebuild cap; tags the crash context with what triggered the rebuild. */
  private admitRebuild(trigger: string): boolean {
    const now = Date.now();
    this.rebuildTimestamps = this.rebuildTimestamps.filter(
      (t) => now - t < NativeCallEngine.REBUILD_WINDOW_MS
    );
    if (this.rebuildTimestamps.length >= NativeCallEngine.REBUILD_BUDGET) {
      log("rebuild skipped — budget exhausted", trigger);
      return false;
    }
    this.rebuildTimestamps.push(now);
    setLiveLessonCrashContext({ recoveryTrigger: trigger });
    return true;
  }

  /** Run `fn` once the min gap and rolling budget allow another rebuild. Latest call wins. */
  private deferRebuild(fn: () => void): void {
    if (this.disposed) return;
    const now = Date.now();
    const gapWait = this.lastRebuildAt + NativeCallEngine.MIN_REBUILD_GAP_MS - now;
    const budgetWait =
      this.rebuildTimestamps.length >= NativeCallEngine.REBUILD_BUDGET
        ? this.rebuildTimestamps[0] + NativeCallEngine.REBUILD_WINDOW_MS - now
        : 0;
    if (this.deferredRebuildTimer) clearTimeout(this.deferredRebuildTimer);
    this.deferredRebuildTimer = setTimeout(() => {
      this.deferredRebuildTimer = null;
      if (!this.disposed) fn();
    }, Math.max(gapWait, budgetWait, 0) + 50);
  }

  private async drainPendingIce() {
    if (!this.pc) return;
    const pc = this.pc;
    const gen = this.pcGeneration;
    const pending = this.pendingRemoteIce.splice(0);
    for (const candidate of pending) {
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate as any));
      } catch (err) {
        log("drain ICE failed", err);
      }
    }
  }

  private async applyRemoteOffer(
    offer: RTCSessionDescriptionInit,
    allowRebuild = true
  ): Promise<void> {
    if (this.disposed) return;
    // Only a real glare (we already have an offer out) or an offer from a rebuilt
    // partner connection needs a fresh PC here. An ICE-restart offer — what the
    // partner sends to repair a wifi blip — arrives on an established PC with a
    // remote description already set; it used to be treated as a conflict, which
    // rebuilt this phone's PC and blanked the video for seconds.
    const current = this.pc;
    const canAnswerInPlace =
      !!current &&
      current.signalingState === "stable" &&
      !!current.remoteDescription &&
      isSameTransportOffer(offer.sdp, current.remoteDescription.sdp);
    const blocked =
      !!current &&
      !canAnswerInPlace &&
      (current.signalingState === "have-local-offer" || !!current.remoteDescription);
    if (canAnswerInPlace) {
      log("remote ICE-restart offer — answering on the existing connection");
      this.emitLessonAction("ice_restart_answered");
    }
    if (blocked) {
      if (!allowRebuild || !this.localStream) return;
      if (!this.resetPeerConnectionForRenegotiation("remote_offer_glare")) {
        // Never drop the partner's offer — retry once the rebuild gap/budget allows.
        this.deferRebuild(() => {
          if (this.resetPeerConnectionForRenegotiation("remote_offer_glare")) {
            void this.applyRemoteOffer(offer, false);
          }
        });
        return;
      }
      return this.applyRemoteOffer(offer, false);
    }
    if (!this.pc) {
      this.pendingRemoteOffer = offer;
      return;
    }
    const pc = this.pc;
    const gen = this.pcGeneration;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer as any));
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      await this.drainPendingIce();
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      const answer = await pc.createAnswer();
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      await pc.setLocalDescription(answer);
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      this.socket.emit(CALL_EVENTS.ON_ANSWER, {
        answer,
        userInfo: this.buildUserInfo(),
      });
    } catch (err) {
      if (this.pc !== pc || this.pcGeneration !== gen) return;
      this.emitSignalingError(err);
    }
  }

  private async createAndSendOffer() {
    if (!this.pc || this.disposed || this.offerInFlight) return;
    const pc = this.pc;
    const gen = this.pcGeneration;
    if (pc.localDescription) return;
    if (pc.connectionState === "closed" || pc.signalingState === "closed") return;

    this.offerInFlight = true;
    try {
      const offer = await pc.createOffer({});
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      await pc.setLocalDescription(offer);
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) return;
      this.socket.emit(CALL_EVENTS.ON_OFFER, {
        offer,
        userInfo: this.buildUserInfo(),
      });
    } catch (err) {
      if (this.pc === pc && this.pcGeneration === gen) {
        this.emitSignalingError(err, "createOffer");
      }
    } finally {
      this.offerInFlight = false;
    }
  }

  private clearRemoteStream() {
    const stream = this.remoteStream;
    this.remoteStream = null;
    this.remoteTrackIds.clear();
    if (!stream) return;
    try {
      stream.getTracks().forEach((track) => {
        (track as { onended?: null }).onended = null;
        track.stop();
        stream.removeTrack(track);
      });
    } catch {
      /* remote cleanup is best-effort */
    }
    this.events.onRemoteStream?.(null);
  }

  /** Log renegotiation races; only surface real failures to the UI. */
  private emitSignalingError(err: unknown, source = "signaling") {
    const message = err instanceof Error ? err.message : String(err);
    if (isBenignWebRtcSignalingError(message)) {
      log("benign signaling error", source, message);
      return;
    }
    this.events.onError?.(err instanceof Error ? err : new Error(message));
  }

  private emitJoin() {
    const userInfo = this.buildUserInfo();
    const send = () => {
      log("emitting ON_CALL_JOIN", userInfo);
      this.socket.emit(CALL_EVENTS.ON_CALL_JOIN, { userInfo });
      if (!this.joinTracked) {
        this.joinTracked = true;
        track("lesson_joined", { booking_id: String(this.sessionId) });
      }
    };
    if (this.socket.connected) {
      send();
    } else {
      this.queueConnectHandler(send);
    }
  }

  /** Give ops the mobile environment snapshot that web clients already send. */
  private async emitClientDiagnostics(): Promise<void> {
    if (this.disposed || !this.socket.connected) return;
    try {
      const network = await NetInfo.fetch();
      if (this.disposed || !this.socket.connected) return;
      this.socket.emit("CLIENT_CALL_DIAGNOSTICS", {
        sessionId: this.sessionId,
        role: this.role === "Trainer" ? "trainer" : "trainee",
        env: {
          platform: Platform.OS,
          os: Device.osVersion ?? null,
          model: Device.modelName ?? null,
          appVersion: getClientSnapshot().appVersion,
          nativeBuild: getClientSnapshot().nativeBuild,
          client: "native_app",
          connectionType: network.type ?? null,
          downlink: (() => {
            const value = (network.details as { downlink?: unknown } | null | undefined)
              ?.downlink;
            return typeof value === "number" ? value : null;
          })(),
          hasRTCPeerConnection: true,
          hasGetUserMedia: true,
          // Last measured WebRTC RTT, seconds (same unit as call-quality samples).
          rtt: this.lastRttSec ?? undefined,
        },
      });
    } catch {
      /* diagnostics must never affect call startup */
    }
  }

  /** Displace the other device and re-run the join handshake on this socket. */
  requestTakeover(): void {
    if (this.disposed) return;
    const userInfo = this.buildUserInfo();
    const send = () => {
      log("emitting CALL_JOIN_TAKEOVER", userInfo);
      this.socket.emit(CALL_EVENTS.CALL_JOIN_TAKEOVER, { userInfo });
    };
    if (this.socket.connected) {
      send();
    } else {
      this.queueConnectHandler(send);
    }
  }

  private queueConnectHandler(handler: () => void) {
    if (this.disposed) return;
    const wrapped = () => {
      this.pendingConnectHandlers.delete(wrapped);
      if (!this.disposed) handler();
    };
    this.pendingConnectHandlers.add(wrapped);
    this.socket.on("connect", wrapped);
  }

  private buildUserInfo() {
    return {
      from_user: this.fromUser._id,
      to_user: this.toUser._id,
      sessionId: this.sessionId,
      peerId: this.peerId,
      joinGeneration: this.joinGeneration,
      /** Web skips PeerJS `peer.call` and uses ON_OFFER/ON_ANSWER when set. */
      signalingMode: "socket-webrtc" as const,
    };
  }

  /** Lower Mongo id offers first — stable across trainer/trainee and iOS/Android. */
  private shouldInitiateOffer(): boolean {
    return String(this.fromUser._id).localeCompare(String(this.toUser._id)) < 0;
  }

  /** Why we are entering `reconnecting` — read when the spell is reported. */
  private noteReconnectTrigger(trigger: string) {
    if (this.status !== "reconnecting") this.reconnectTrigger = trigger;
  }

  private reconnectContext() {
    const pc = this.pc as any;
    return {
      role: this.role === "Trainer" ? "trainer" : "trainee",
      trigger: this.reconnectTrigger,
      reconnectCount: this.reconnectCount,
      iceConnectionState: pc?.iceConnectionState ?? "unknown",
      connectionState: pc?.connectionState ?? "unknown",
      signalingState: pc?.signalingState ?? "unknown",
      pcGeneration: this.pcGeneration,
      remoteJoined: this.remoteJoined,
      msSinceCallStart: this.callStartedAt ? Date.now() - this.callStartedAt : null,
    };
  }

  private setStatus(status: CallEngineStatus) {
    if (this.status === status) return;
    const prev = this.status;
    this.status = status;
    if (status === "reconnecting") {
      this.reconnectStartedAt = Date.now();
      this.reconnectCount += 1;
      this.lastReconnectEndedAt = null;
    }
    if (status === "failed" || status === "reconnecting") {
      reportOpsEvent({
        event_type: "CLIENT_CALL_ERROR",
        category: "call",
        severity: status === "failed" ? "error" : "warning",
        session_id: this.sessionId,
        title: `Native call ${status}`,
        summary:
          status === "reconnecting"
            ? `Call engine entered reconnecting (${this.reconnectTrigger})`
            : `Call engine entered ${status}`,
        payload: {
          engineStatus: status,
          ...this.reconnectContext(),
        },
        // Unique — a session-only key makes later crashes duplicate the first reconnect.
        correlation_id: `${this.sessionId}:${status}:${Date.now()}`,
      });
      if (status === "reconnecting") {
        this.emitLessonAction("reconnecting", { trigger: this.reconnectTrigger });
      }
    } else if (prev === "reconnecting" && this.reconnectStartedAt != null) {
      // Leaving `reconnecting`: report how long it lasted and how it ended, so a
      // warning is never left hanging with no way to tell a blip from a drop.
      const durationMs = Date.now() - this.reconnectStartedAt;
      this.reconnectStartedAt = null;
      this.lastReconnectEndedAt = Date.now();
      if (status === "connected") {
        reportOpsEvent({
          event_type: "CLIENT_CALL_RECOVERED",
          category: "call",
          severity: "info",
          session_id: this.sessionId,
          title: "Native call recovered",
          summary: `Recovered after ${Math.round(durationMs / 100) / 10}s (${this.reconnectTrigger})`,
          payload: { durationMs, ...this.reconnectContext() },
          correlation_id: `${this.sessionId}:recovered:${Date.now()}`,
        });
        this.emitLessonAction("reconnect_recovered", {
          durationMs,
          trigger: this.reconnectTrigger,
        });
      } else {
        this.emitLessonAction("reconnect_abandoned", {
          durationMs,
          trigger: this.reconnectTrigger,
          endedAs: status,
        });
      }
    }
    this.events.onStatus?.(status);
  }

  /** Ops: stream milestones → CLIENT_LESSON_ACTION (admin Live Lessons). */
  private emitLessonAction(
    action: string,
    detail?: Record<string, unknown>
  ): void {
    if (!this.socket?.connected || !this.sessionId) return;
    try {
      this.socket.emit("CLIENT_LESSON_ACTION", {
        sessionId: this.sessionId,
        role: this.role,
        lessonAction: {
          action,
          ...(detail || {}),
          at: Date.now(),
          client: "native",
        },
      });
    } catch {
      /* non-fatal */
    }
  }

  // ── Public read-only state ────────────────────────────────────────────────

  getStatus(): CallEngineStatus {
    return this.status;
  }
  getLocalStream(): MediaStream | null {
    return this.localStream;
  }
  getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }
  hasRemoteJoined(): boolean {
    return this.remoteJoined;
  }

  getConnectionDiagnostics(): {
    connectionState: string;
    remoteAudioTracks: number;
    remoteVideoTracks: number;
    iceConnectionState: string;
    pcGeneration: number;
  } {
    const ice = (this.pc as any)?.iceConnectionState as string | undefined;
    return {
      connectionState: this.connectionState,
      remoteAudioTracks: this.remoteStream?.getAudioTracks().length ?? 0,
      remoteVideoTracks: this.remoteStream?.getVideoTracks().length ?? 0,
      iceConnectionState: ice ?? "unknown",
      pcGeneration: this.pcGeneration,
    };
  }

  getPcGeneration(): number {
    return this.pcGeneration;
  }

  /**
   * Aggregate WebRTC stats into a small set of numbers the UI uses for
   * the connection-quality pill. We collapse the verbose RTCStatsReport
   * down to RTT, jitter, and packet-loss percent — enough to decide
   * red/yellow/green without bloating the consumer.
   *
   * `getStats()` is async; the UI calls this on a ~2 s interval.
   */
  async getRealtimeNetworkStats(): Promise<{
    rttMs: number | null;
    jitterMs: number | null;
    packetLossPct: number | null;
    iceConnectionState: string;
    usingRelay: boolean;
  }> {
    const pc = this.pc as any;
    const gen = this.pcGeneration;
    if (
      !pc?.getStats ||
      this.disposed ||
      this.rebuildInFlight ||
      pc.connectionState === "closed" ||
      pc.signalingState === "closed"
    ) {
      return {
        rttMs: null,
        jitterMs: null,
        packetLossPct: null,
        iceConnectionState: pc?.iceConnectionState ?? "unknown",
        usingRelay: this.usingRelay,
      };
    }
    try {
      const report = await pc.getStats();
      if (this.disposed || this.pc !== pc || this.pcGeneration !== gen) {
        return {
          rttMs: null,
          jitterMs: null,
          packetLossPct: null,
          iceConnectionState: "unknown",
          usingRelay: this.usingRelay,
        };
      }
      const parsed = parseWebRtcStatsReport(report);
      const prev =
        this.lastInboundCounters?.gen === gen ? this.lastInboundCounters.counters : null;
      const packetLossPct = intervalPacketLossPct(prev, parsed.counters);
      this.lastInboundCounters = { gen, counters: parsed.counters };
      this.usingRelay = parsed.usingRelay;
      if (parsed.rttMs != null) this.lastRttSec = parsed.rttMs / 1000;
      return {
        rttMs: parsed.rttMs,
        jitterMs: parsed.jitterMs,
        packetLossPct,
        iceConnectionState: (pc.iceConnectionState as string | undefined) ?? "unknown",
        usingRelay: this.usingRelay,
      };
    } catch {
      return {
        rttMs: null,
        jitterMs: null,
        packetLossPct: null,
        iceConnectionState: "unknown",
        usingRelay: this.usingRelay,
      };
    }
  }
}
