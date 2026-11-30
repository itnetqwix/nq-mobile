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

type LkRoom = {
  connect: (url: string, token: string) => Promise<void>;
  disconnect: () => Promise<void> | void;
  on: (ev: string, cb: (...args: unknown[]) => void) => void;
  localParticipant: {
    setMicrophoneEnabled: (on: boolean) => Promise<unknown>;
    setCameraEnabled: (on: boolean) => Promise<unknown>;
  };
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
  private socketBindings: Array<() => void> = [];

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

  async start(): Promise<void> {
    if (this.disposed) throw new Error("Engine already disposed");
    this.setStatus("preparing");
    this.attachSocketHandlers();
    const creds = await fetchLivekitToken(this.cfg.sessionId);
    if (!creds?.token || !creds.url) {
      const err = new Error(LIVEKIT_FAIL);
      this.events.onError?.(err);
      this.setStatus("failed");
      throw err;
    }
    let RoomCtor: new () => LkRoom;
    try {
      require("@livekit/react-native").registerGlobals();
      RoomCtor = require("livekit-client").Room;
    } catch {
      const err = new Error(
        "LiveKit SDK is not in this app build. This lesson cannot fall back to P2P."
      );
      this.events.onError?.(err);
      this.setStatus("failed");
      throw err;
    }
    try {
      this.localStream = (await mediaDevices.getUserMedia({
        audio: true,
        video: !this.cfg.startWithCameraOff,
      })) as unknown as MediaStream;
      this.events.onLocalStream?.(this.localStream);
    } catch (err) {
      this.events.onError?.(err as Error);
      this.setStatus("failed");
      throw err;
    }
    const room = new RoomCtor();
    this.room = room;
    room.on("trackSubscribed", (...args: unknown[]) => {
      const track = args[0] as { mediaStreamTrack?: MediaStreamTrack } | undefined;
      if (!track?.mediaStreamTrack) return;
      const remote = new MediaStream();
      remote.addTrack(track.mediaStreamTrack as never);
      this.events.onRemoteStream?.(remote);
      this.setStatus("connected");
      this.events.onBothJoined?.();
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
    try {
      await room.connect(creds.url, creds.token);
      await room.localParticipant.setMicrophoneEnabled(!this.cfg.startWithMicOff);
      await room.localParticipant.setCameraEnabled(!this.cfg.startWithCameraOff);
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
    void this.room?.localParticipant.setMicrophoneEnabled(enabled);
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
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
    void this.room?.localParticipant.setCameraEnabled(enabled);
    this.localStream?.getVideoTracks().forEach((t) => {
      t.enabled = enabled;
    });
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
    void this.room?.disconnect();
    this.room = null;
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.setStatus("ended");
  }
}
