import type { Socket } from "socket.io-client";
import { mediaDevices, MediaStream } from "react-native-webrtc";
import { CALL_EVENTS } from "./callEvents";
import { fetchLivekitToken } from "./sessionLiveApi";
import type {
  NativeCallEngineConfig,
  NativeCallEngineEvents,
} from "./NativeCallEngine";
import type { CallEngineStatus, IceServer } from "./types";
import type { LessonNetworkTier } from "./lessonNetworkTier";

const LIVEKIT_FAIL =
  "LiveKit is unavailable. Retry join — this lesson does not fall back to P2P.";

const SIGNAL_RETRYABLE =
  /timed out|signal connection|network request failed|websocket|could not establish/i;

const CONNECT_ATTEMPTS = 3;
const CONNECT_OPTS = {
  autoSubscribe: true,
  /** Default 15s is tight on cellular / first DNS after cold start. */
  websocketTimeout: 25_000,
  peerConnectionTimeout: 25_000,
} as const;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function livekitHost(url: string): string {
  try {
    return new URL(url.replace(/^ws/i, "http")).host || url;
  } catch {
    return url;
  }
}

type LkLocalParticipant = {
  publishTrack: (
    track: MediaStreamTrack,
    opts?: { source?: string; name?: string }
  ) => Promise<unknown>;
  setMicrophoneEnabled: (on: boolean) => Promise<unknown>;
  setCameraEnabled: (on: boolean) => Promise<unknown>;
};

type LkRoom = {
  connect: (
    url: string,
    token: string,
    opts?: {
      autoSubscribe?: boolean;
      websocketTimeout?: number;
      peerConnectionTimeout?: number;
    }
  ) => Promise<void>;
  disconnect: () => Promise<void> | void;
  on: (ev: string, cb: (...args: unknown[]) => void) => void;
  localParticipant: LkLocalParticipant;
};

/** LocalTrackPublication — mute()/unmute() signal the SFU, so peers learn the real state. */
type LkPublication = {
  isMuted?: boolean;
  kind?: string;
  mute?: () => Promise<unknown> | void;
  unmute?: () => Promise<unknown> | void;
};

type LkRemoteTrack = {
  mediaStreamTrack?: MediaStreamTrack;
  kind?: string;
};

/**
 * LiveKit adapter. Selected when join-readiness `media === 'livekit'`.
 * Hard-fails if the RN LiveKit SDK is not in this native build.
 */
export class LiveKitCallEngine {
  private disposed = false;
  private status: CallEngineStatus = "idle";
  private room: LkRoom | null = null;
  private localStream: MediaStream | null = null;
  /** One persistent remote MediaStream — audio/video subscribe separately. */
  private remoteStream: MediaStream | null = null;
  private remoteTrackIds = new Set<string>();
  private socketBindings: Array<() => void> = [];
  /** True when local preview tracks were published (not LiveKit's second camera). */
  private publishedLocalTracks = false;
  /** Mic publication, so mute goes through LiveKit (SFU + peer events), not just the raw track. */
  private micPublication: LkPublication | null = null;

  constructor(
    private cfg: NativeCallEngineConfig,
    private events: NativeCallEngineEvents
  ) {}

  getStatus(): CallEngineStatus {
    return this.status;
  }

  private setStatus(s: CallEngineStatus) {
    this.status = s;
    this.events.onStatus?.(s);
  }

  private upsertRemoteTrack(mst: MediaStreamTrack) {
    if (this.disposed) return;
    if (!this.remoteStream) {
      this.remoteStream = new MediaStream();
    }
    if (this.remoteTrackIds.has(mst.id)) {
      this.events.onRemoteStream?.(this.remoteStream);
      return;
    }
    try {
      const endedSameKind = this.remoteStream
        .getTracks()
        .filter((t) => t.kind === mst.kind && t.readyState === "ended");
      for (const ended of endedSameKind) {
        try {
          this.remoteStream.removeTrack(ended);
          this.remoteTrackIds.delete(ended.id);
        } catch {
          /* ignore */
        }
      }
      this.remoteStream.addTrack(mst as never);
      this.remoteTrackIds.add(mst.id);
    } catch {
      /* addTrack can throw if the track is already attached */
    }
    this.events.onRemoteStream?.(this.remoteStream);
    if (this.remoteStream.getVideoTracks().length > 0) {
      this.setStatus("connected");
      this.events.onBothJoined?.();
    }
  }

  private removeRemoteTrack(mst: MediaStreamTrack | undefined) {
    if (this.disposed || !mst || !this.remoteStream) return;
    this.remoteTrackIds.delete(mst.id);
    try {
      this.remoteStream.removeTrack(mst as never);
    } catch {
      /* already detached */
    }
    // Keep the MediaStream object so RTCView does not remount to a loader.
    this.events.onRemoteStream?.(this.remoteStream);
  }

  async start(): Promise<void> {
    if (this.disposed) throw new Error("Engine already disposed");
    this.setStatus("preparing");
    this.attachSocketHandlers();
    let RoomCtor: new () => LkRoom;
    let TrackSource: { Camera: string; Microphone: string } | null = null;
    let AudioSession: {
      startAudioSession?: () => Promise<void>;
      configureAudio?: (opts: Record<string, unknown>) => Promise<void>;
    } | null = null;
    try {
      // Idempotent — also called from index.ts at boot.
      require("@livekit/react-native").registerGlobals();
      const rn = require("@livekit/react-native");
      AudioSession = rn.AudioSession ?? null;
      const lk = require("livekit-client");
      RoomCtor = lk.Room;
      TrackSource = lk.Track?.Source ?? null;
    } catch {
      const err = new Error(
        "LiveKit SDK is not in this app build. This lesson cannot fall back to P2P."
      );
      this.events.onError?.(err);
      this.setStatus("failed");
      throw err;
    }
    try {
      await AudioSession?.configureAudio?.({
        android: {
          preferredOutputList: ["speaker", "earpiece", "headset", "bluetooth"],
        },
        ios: {
          defaultOutput: "speaker",
        },
      });
      await AudioSession?.startAudioSession?.();
    } catch {
      /* preview still works without AudioSession on some builds */
    }

    const room = new RoomCtor();
    this.room = room;
    room.on("trackSubscribed", (...args: unknown[]) => {
      const track = args[0] as LkRemoteTrack | undefined;
      const publication = args[1] as LkPublication | undefined;
      const mst = track?.mediaStreamTrack;
      if (!mst) return;
      this.upsertRemoteTrack(mst);
      // LiveKit's mute flag is the truth for "can they be heard"; the socket event is a hint.
      if (track?.kind === "audio") {
        this.events.onRemoteMute?.(!!publication?.isMuted);
      }
    });
    const onRemoteTrackMute = (muted: boolean) => (...args: unknown[]) => {
      const publication = args[0] as LkPublication | undefined;
      const participant = args[1] as { isLocal?: boolean } | undefined;
      if (participant?.isLocal) return;
      if (publication?.kind === "audio") this.events.onRemoteMute?.(muted);
    };
    room.on("trackMuted", onRemoteTrackMute(true));
    room.on("trackUnmuted", onRemoteTrackMute(false));
    room.on("trackUnsubscribed", (...args: unknown[]) => {
      const track = args[0] as LkRemoteTrack | undefined;
      this.removeRemoteTrack(track?.mediaStreamTrack);
    });
    room.on("participantConnected", () => {
      this.events.onPeerJoined?.({
        from_user: this.cfg.toUser._id,
        to_user: this.cfg.fromUser._id,
        sessionId: this.cfg.sessionId,
      });
    });
    room.on("participantDisconnected", () => this.events.onPeerDisconnected?.());
    room.on("disconnected", () => {
      if (!this.disposed) this.setStatus("reconnecting");
    });
    room.on("reconnected", () => this.setStatus("connected"));
    // Meet-style speaking rings — LiveKit SFU already computes active speakers.
    room.on("activeSpeakersChanged", (...args: unknown[]) => {
      const speakers = (args[0] as Array<{
        identity?: string;
        audioLevel?: number;
        isLocal?: boolean;
      }>) ?? [];
      let local = 0;
      let remote = 0;
      const myId = String(this.cfg.fromUser._id);
      const peerId = String(this.cfg.toUser._id);
      for (const s of speakers) {
        const id = String(s.identity ?? "");
        const level = Math.min(1, Math.max(0, Number(s.audioLevel ?? 0.6)));
        if (s.isLocal || id === myId) local = Math.max(local, level);
        else if (id === peerId || id) remote = Math.max(remote, level);
      }
      this.events.onSpeakingLevels?.({ local, remote });
    });

    let lastConnectErr: Error | null = null;
    let connectedUrl = "";
    for (let attempt = 1; attempt <= CONNECT_ATTEMPTS; attempt++) {
      if (this.disposed) throw new Error("Engine already disposed");
      const creds = await fetchLivekitToken(this.cfg.sessionId);
      if (!creds?.token || !creds.url) {
        const err = new Error(LIVEKIT_FAIL);
        this.events.onError?.(err);
        this.setStatus("failed");
        throw err;
      }
      connectedUrl = creds.url;
      try {
        // Signal first (web parity). Camera capture after — never block WSS on getUserMedia.
        await room.connect(creds.url, creds.token, { ...CONNECT_OPTS });
        lastConnectErr = null;
        break;
      } catch (err) {
        lastConnectErr = err instanceof Error ? err : new Error(String(err));
        try {
          await room.disconnect();
        } catch {
          /* reset for next attempt */
        }
        if (
          attempt >= CONNECT_ATTEMPTS ||
          !SIGNAL_RETRYABLE.test(lastConnectErr.message)
        ) {
          break;
        }
        await sleep(800 * attempt);
      }
    }
    if (lastConnectErr) {
      const host = livekitHost(connectedUrl);
      const wrapped = new Error(
        `LiveKit could not reach media server (${host}): ${lastConnectErr.message}`
      );
      this.events.onError?.(wrapped);
      this.setStatus("failed");
      throw wrapped;
    }

    try {
      // Single camera capture for preview + publish. Do NOT also call
      // setCameraEnabled(true) — that opens a second capture and blanks the phone preview.
      const meetLikeAudio = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      } as unknown as boolean;
      try {
        this.localStream = (await mediaDevices.getUserMedia({
          audio: meetLikeAudio,
          video: !this.cfg.startWithCameraOff,
        })) as unknown as MediaStream;
      } catch {
        this.localStream = (await mediaDevices.getUserMedia({
          audio: true,
          video: !this.cfg.startWithCameraOff,
        })) as unknown as MediaStream;
      }
      if (this.cfg.startWithMicOff) {
        this.localStream.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      this.events.onLocalStream?.(this.localStream);
      const local = this.localStream;
      for (const track of local.getTracks()) {
        const source =
          track.kind === "video"
            ? TrackSource?.Camera ?? "camera"
            : TrackSource?.Microphone ?? "microphone";
        const pub = (await room.localParticipant.publishTrack(
          track as unknown as MediaStreamTrack,
          {
            source,
            name: track.kind === "video" ? "camera" : "mic",
          }
        )) as LkPublication | undefined;
        if (track.kind === "audio" && pub) this.micPublication = pub;
      }
      if (this.cfg.startWithMicOff) {
        // Tell the SFU too — a raw track.enabled=false alone leaves the publication "unmuted".
        void Promise.resolve(this.micPublication?.mute?.()).catch(() => undefined);
      }
      this.publishedLocalTracks = true;
    } catch (err) {
      const wrapped = err instanceof Error ? err : new Error(LIVEKIT_FAIL);
      this.events.onError?.(wrapped);
      this.setStatus("failed");
      throw wrapped;
    }
    this.emitJoin();
    this.setStatus("joining");
  }

  private emitJoin() {
    this.cfg.socket.emit(CALL_EVENTS.ON_CALL_JOIN, {
      userInfo: {
        from_user: this.cfg.fromUser._id,
        to_user: this.cfg.toUser._id,
        sessionId: this.cfg.sessionId,
      },
    });
  }

  private attachSocketHandlers() {
    const socket: Socket = this.cfg.socket;
    const onMute = (payload: { isMuted?: boolean; muteStatus?: boolean }) => {
      const muted =
        typeof payload?.isMuted === "boolean"
          ? payload.isMuted
          : !!payload?.muteStatus;
      this.events.onRemoteMute?.(muted);
    };
    const onStopFeed = (payload: { feedStatus?: boolean }) => {
      this.events.onRemoteStopFeed?.(!!payload?.feedStatus);
    };
    const onClose = () => {
      this.events.onPeerLeft?.();
      this.dispose();
    };
    const onCallLeave = (payload: { userId?: string; sessionId?: string }) => {
      if (
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(this.cfg.sessionId)
      )
        return;
      if (
        payload?.userId != null &&
        String(payload.userId) !== String(this.cfg.toUser._id)
      )
        return;
      this.events.onPeerDisconnected?.();
    };
    const onCallEnd = () => {
      this.events.onPeerLeft?.();
      this.events.onClose?.();
      this.dispose();
    };
    const onJoinDenied = (payload: {
      sessionId?: string;
      message?: string;
      canTakeOver?: boolean;
    }) => {
      this.events.onJoinDenied?.(payload);
      if (!payload?.canTakeOver) this.dispose();
    };
    const onSlotTakenOver = (payload: { sessionId?: string; message?: string }) => {
      this.events.onSlotTakenOver?.(payload);
      this.dispose();
    };
    socket.on(CALL_EVENTS.MUTE_ME, onMute);
    socket.on(CALL_EVENTS.STOP_FEED, onStopFeed);
    socket.on(CALL_EVENTS.ON_CLOSE, onClose);
    socket.on(CALL_EVENTS.ON_CALL_LEAVE, onCallLeave);
    socket.on(CALL_EVENTS.CALL_END, onCallEnd);
    socket.on(CALL_EVENTS.ON_BOTH_JOIN, () => this.events.onBothJoined?.());
    socket.on(CALL_EVENTS.CALL_JOIN_DENIED, onJoinDenied);
    socket.on(CALL_EVENTS.CALL_SLOT_TAKEN_OVER, onSlotTakenOver);
    this.socketBindings.push(() => socket.off(CALL_EVENTS.MUTE_ME, onMute));
    this.socketBindings.push(() => socket.off(CALL_EVENTS.STOP_FEED, onStopFeed));
    this.socketBindings.push(() => socket.off(CALL_EVENTS.ON_CLOSE, onClose));
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.ON_CALL_LEAVE, onCallLeave)
    );
    this.socketBindings.push(() => socket.off(CALL_EVENTS.CALL_END, onCallEnd));
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.CALL_JOIN_DENIED, onJoinDenied)
    );
    this.socketBindings.push(() =>
      socket.off(CALL_EVENTS.CALL_SLOT_TAKEN_OVER, onSlotTakenOver)
    );
  }

  setMicEnabled(enabled: boolean): boolean {
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
    // Only use LiveKit's capture helper when we did not publish our own tracks.
    if (!this.publishedLocalTracks) {
      void this.room?.localParticipant.setMicrophoneEnabled(enabled);
    } else if (this.micPublication) {
      // Signal the real state to the SFU so the peer's mute badge and audio match.
      const op = enabled
        ? this.micPublication.unmute?.()
        : this.micPublication.mute?.();
      void Promise.resolve(op)
        .then(() => {
          // mute()/unmute() own the raw track too; re-assert after they settle.
          this.localStream?.getAudioTracks().forEach((t) => {
            t.enabled = enabled;
          });
        })
        .catch(() => undefined);
    }
    this.cfg.socket.emit(CALL_EVENTS.MUTE_ME, {
      isMuted: !enabled,
      muteStatus: !enabled,
      userInfo: {
        from_user: this.cfg.fromUser._id,
        to_user: this.cfg.toUser._id,
        sessionId: this.cfg.sessionId,
      },
    });
    return enabled;
  }

  setCameraEnabled(enabled: boolean): boolean {
    this.localStream?.getVideoTracks().forEach((t) => {
      t.enabled = enabled;
    });
    if (!this.publishedLocalTracks) {
      void this.room?.localParticipant.setCameraEnabled(enabled);
    }
    this.cfg.socket.emit(CALL_EVENTS.STOP_FEED, {
      feedStatus: enabled,
      userInfo: {
        from_user: this.cfg.fromUser._id,
        to_user: this.cfg.toUser._id,
        sessionId: this.cfg.sessionId,
      },
    });
    return enabled;
  }

  setNetworkAdaptation(_tier: LessonNetworkTier): void {
    return;
  }

  switchCamera(): void {
    const track = this.localStream?.getVideoTracks()[0] as
      | (MediaStreamTrack & { _switchCamera?: () => void })
      | undefined;
    try {
      track?._switchCamera?.();
    } catch (err) {
      this.events.onError?.(err as Error);
    }
  }

  endCall(): void {
    this.cfg.socket.emit(CALL_EVENTS.ON_CLOSE, {
      userInfo: {
        from_user: this.cfg.fromUser._id,
        to_user: this.cfg.toUser._id,
        sessionId: this.cfg.sessionId,
      },
    });
    this.dispose();
    this.events.onClose?.();
  }

  updateIceServers(_servers?: IceServer[]): void {
    return;
  }

  reconnectPeer(_trigger?: string): void {
    this.emitJoin();
  }

  rejoinSignal(): void {
    this.emitJoin();
  }

  requestTakeover(): void {
    this.cfg.socket.emit(CALL_EVENTS.CALL_JOIN_TAKEOVER, {
      userInfo: {
        from_user: this.cfg.fromUser._id,
        to_user: this.cfg.toUser._id,
        sessionId: this.cfg.sessionId,
      },
    });
  }

  getPcGeneration(): number {
    return 0;
  }

  async getRealtimeNetworkStats() {
    return {
      rttMs: null as number | null,
      jitterMs: null as number | null,
      packetLossPct: null as number | null,
      iceConnectionState: this.status === "connected" ? "connected" : "new",
      usingRelay: false,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.socketBindings.forEach((off) => off());
    this.socketBindings = [];
    const room = this.room;
    this.room = null;
    const local = this.localStream;
    this.localStream = null;
    this.remoteStream = null;
    this.remoteTrackIds.clear();
    // LiveKit only logs "data channel closed unexpectedly" when the engine is
    // still open and the publisher PC is connected — so mute → disconnect first,
    // then stop our preview MediaStream. Never stop tracks while room is live.
    void (async () => {
      try {
        if (!this.publishedLocalTracks) {
          await room?.localParticipant.setCameraEnabled(false);
          await room?.localParticipant.setMicrophoneEnabled(false);
        }
      } catch {
        /* already tearing down */
      }
      try {
        await room?.disconnect();
      } catch {
        /* already closed */
      }
      try {
        local?.getTracks().forEach((t) => t.stop());
      } catch {
        /* noop */
      }
    })();
    this.setStatus("ended");
  }
}
