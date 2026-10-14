/**
 * Reports local clip buffer readiness to the lesson room and tracks
 * backend sessionPhase (waiting → buffering → countdown → live).
 *
 * Phase 1 delivery: progressive MP4 only (`LESSON_CLIP_DELIVERY` in sessionContract).
 * Phase 2 HLS/ABR is deferred on purpose — do not add adaptive playlist
 * switching here until that constant is flipped.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import {
  LESSON_READY_COUNTDOWN_SECONDS,
  LESSON_SESSION_PHASE,
  LESSON_SOCKET_EVENTS,
  type LessonSessionPhase,
} from "@/lib/sessions/sessionContract";
import { clipIdOf, type ClipRecord } from "../clipSyncUtils";
import {
  computeClipsInteractive,
  evaluatePaneStatesForReady,
  shouldEmitEmptyVideoReady,
} from "../lessonVideoReadyUtils";

const EMPTY_READY_GRACE_MS = 12_000;

function clipKeyOf(clips: ClipRecord[]): string {
  return clips
    .map((c) => clipIdOf(c))
    .filter(Boolean)
    .sort()
    .join("|");
}

export type LessonVideoReadiness = {
  sessionPhase: LessonSessionPhase;
  countdownEndsAt: number | null;
  countdownSecondsLeft: number | null;
  trainerVideoReady: boolean;
  traineeVideoReady: boolean;
  clipsInteractive: boolean;
  localReady: boolean;
  /** Mid-play local stall (does not clear ready marks). */
  localBuffering: boolean;
  /** Peer mid-play stall via LESSON_VIDEO_BUFFERING relay. */
  peerBuffering: boolean;
  reportPaneStates: (
    states: Array<{ ready: boolean; bufferedAhead?: number }>
  ) => void;
  /** Mid-lesson stall / recover — relays to peer; calls onStallRecovered when clearing. */
  reportMidPlayBuffering: (stalling: boolean, bufferedSeconds?: number) => void;
};

type Args = {
  socket: Socket | null;
  sessionId: string;
  selectedClips: ClipRecord[];
  bothInLesson: boolean;
  timerStatus?: string | null;
  /** Booking/request already attached clips. Empty request → skip video wait. */
  expectSharedClips?: boolean;
  /** Soft-resync playhead after local stall clears while remote is playing. */
  onStallRecovered?: () => void;
};

export function useLessonVideoReadiness({
  socket,
  sessionId,
  selectedClips,
  bothInLesson,
  timerStatus,
  expectSharedClips = false,
  onStallRecovered,
}: Args): LessonVideoReadiness {
  const [sessionPhase, setSessionPhase] = useState<LessonSessionPhase>(
    LESSON_SESSION_PHASE.WAITING_FOR_USERS
  );
  const [countdownEndsAt, setCountdownEndsAt] = useState<number | null>(null);
  const [countdownSecondsLeft, setCountdownSecondsLeft] = useState<number | null>(
    null
  );
  const [trainerVideoReady, setTrainerVideoReady] = useState(false);
  const [traineeVideoReady, setTraineeVideoReady] = useState(false);
  const [bothVideoReady, setBothVideoReady] = useState(false);
  const [localReady, setLocalReady] = useState(false);
  const [localBuffering, setLocalBuffering] = useState(false);
  const [peerBuffering, setPeerBuffering] = useState(false);

  const lastEmitRef = useRef<{ key: string; ready: boolean }>({
    key: "",
    ready: false,
  });
  const lastBufferingAtRef = useRef(0);
  const localBufferingRef = useRef(false);
  const onStallRecoveredRef = useRef(onStallRecovered);
  onStallRecoveredRef.current = onStallRecovered;
  const clipKey = useMemo(() => clipKeyOf(selectedClips), [selectedClips]);

  useEffect(() => {
    if (!socket || !sessionId) return;

    const onPhase = (payload: {
      sessionId?: string;
      sessionPhase?: string;
      countdownEndsAt?: number | null;
      trainerVideoReady?: boolean;
      traineeVideoReady?: boolean;
      bothVideoReady?: boolean;
    }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId))
        return;
      if (payload.sessionPhase) {
        setSessionPhase(payload.sessionPhase as LessonSessionPhase);
      }
      if (payload.countdownEndsAt != null) {
        setCountdownEndsAt(Number(payload.countdownEndsAt) || null);
      } else if (payload.sessionPhase && payload.sessionPhase !== "countdown") {
        setCountdownEndsAt(null);
      }
      if (typeof payload.trainerVideoReady === "boolean") {
        setTrainerVideoReady(payload.trainerVideoReady);
      }
      if (typeof payload.traineeVideoReady === "boolean") {
        setTraineeVideoReady(payload.traineeVideoReady);
      }
      if (typeof payload.bothVideoReady === "boolean") {
        setBothVideoReady(payload.bothVideoReady);
      } else if (
        typeof payload.trainerVideoReady === "boolean" ||
        typeof payload.traineeVideoReady === "boolean"
      ) {
        setBothVideoReady(
          !!(payload.trainerVideoReady && payload.traineeVideoReady)
        );
      }
    };

    const onSync = (payload: {
      sessionId?: string;
      sessionPhase?: string;
      countdownEndsAt?: number | null;
      trainerVideoReady?: boolean;
      traineeVideoReady?: boolean;
      bothVideoReady?: boolean;
      status?: string;
    }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId))
        return;
      onPhase(payload);
      if (payload.sessionPhase) return;
      if (payload.status === "running" || payload.status === "paused") {
        setSessionPhase(LESSON_SESSION_PHASE.LIVE);
      }
      if (payload.status === "ended") {
        setSessionPhase(LESSON_SESSION_PHASE.ENDED);
      }
    };

    socket.on(LESSON_SOCKET_EVENTS.SESSION_PHASE, onPhase);
    socket.on(LESSON_SOCKET_EVENTS.STATE_SYNC, onSync);

    const onPeerBuffering = (payload: {
      sessionId?: string;
      fromRole?: string;
      stalling?: boolean;
    }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId))
        return;
      // Ignore our own echoes if any adapter mis-routes.
      setPeerBuffering(payload?.stalling !== false);
    };
    socket.on(LESSON_SOCKET_EVENTS.VIDEO_BUFFERING, onPeerBuffering);

    return () => {
      socket.off(LESSON_SOCKET_EVENTS.SESSION_PHASE, onPhase);
      socket.off(LESSON_SOCKET_EVENTS.STATE_SYNC, onSync);
      socket.off(LESSON_SOCKET_EVENTS.VIDEO_BUFFERING, onPeerBuffering);
    };
  }, [socket, sessionId]);

  useEffect(() => {
    if (timerStatus === "ended") {
      setSessionPhase(LESSON_SESSION_PHASE.ENDED);
    }
  }, [timerStatus]);

  useEffect(() => {
    if (countdownEndsAt == null) {
      setCountdownSecondsLeft(null);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((countdownEndsAt - Date.now()) / 1000));
      setCountdownSecondsLeft(left > 0 ? left : null);
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [countdownEndsAt]);

  const emitLoading = useCallback(() => {
    if (!socket?.connected || !sessionId) return;
    const ids = selectedClips.map((c) => clipIdOf(c)).filter(Boolean);
    socket.emit(LESSON_SOCKET_EVENTS.VIDEO_LOADING, {
      sessionId,
      clipIds: ids,
    });
  }, [socket, sessionId, selectedClips]);

  const emitBuffering = useCallback(
    (bufferedSeconds?: number, stalling = true) => {
      if (!socket?.connected || !sessionId) return;
      const now = Date.now();
      // Always allow recovery emits; throttle stalling:true floods.
      if (stalling && now - lastBufferingAtRef.current < 2500) return;
      lastBufferingAtRef.current = now;
      const ids = selectedClips.map((c) => clipIdOf(c)).filter(Boolean);
      socket.emit(LESSON_SOCKET_EVENTS.VIDEO_BUFFERING, {
        sessionId,
        clipIds: ids,
        bufferedSeconds,
        stalling,
      });
    },
    [socket, sessionId, selectedClips]
  );

  const reportMidPlayBuffering = useCallback(
    (stalling: boolean, bufferedSeconds?: number) => {
      if (stalling === localBufferingRef.current) {
        if (stalling) emitBuffering(bufferedSeconds, true);
        return;
      }
      localBufferingRef.current = stalling;
      setLocalBuffering(stalling);
      emitBuffering(bufferedSeconds, stalling);
      if (!stalling) {
        onStallRecoveredRef.current?.();
      }
    },
    [emitBuffering]
  );

  const emitReady = useCallback(
    (bufferedSeconds?: number) => {
      if (!socket?.connected || !sessionId) return;
      const ids = selectedClips.map((c) => clipIdOf(c)).filter(Boolean);
      const key = ids.slice().sort().join("|");
      if (lastEmitRef.current.ready && lastEmitRef.current.key === key) return;
      lastEmitRef.current = { key, ready: true };
      socket.emit(LESSON_SOCKET_EVENTS.VIDEO_READY, {
        sessionId,
        clipIds: ids,
        bufferedSeconds,
      });
      // Clear any mid-load stall flag so the peer drops Waiting UI.
      socket.emit(LESSON_SOCKET_EVENTS.VIDEO_BUFFERING, {
        sessionId,
        clipIds: ids,
        bufferedSeconds,
        stalling: false,
      });
      setLocalReady(true);
      localBufferingRef.current = false;
      setLocalBuffering(false);
    },
    [socket, sessionId, selectedClips]
  );

  // New clip set → reset. Camera-only empty ready; booking clips wait for real panes
  // (grace only if they never arrive — never leave a stale empty ready after clips load).
  const prevClipKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const clipChanged = prevClipKeyRef.current !== clipKey;
    prevClipKeyRef.current = clipKey;
    if (clipChanged) {
      lastEmitRef.current = { key: clipKey, ready: false };
      lastBufferingAtRef.current = 0;
      localBufferingRef.current = false;
      setLocalReady(false);
      setBothVideoReady(false);
      setLocalBuffering(false);
      setPeerBuffering(false);
    }
    if (!bothInLesson) return;
    if (!selectedClips.length) {
      if (
        !shouldEmitEmptyVideoReady({
          selectedClipCount: 0,
          expectSharedClips,
          graceElapsed: false,
        })
      ) {
        // expectSharedClips: wait for clips to hydrate; only empty-ready after grace.
        const id = setTimeout(() => {
          if (
            !shouldEmitEmptyVideoReady({
              selectedClipCount: 0,
              expectSharedClips,
              graceElapsed: true,
            })
          ) {
            return;
          }
          if (!socket?.connected || !sessionId) return;
          // Clips may have arrived during the grace window — bail.
          if (prevClipKeyRef.current) return;
          lastEmitRef.current = { key: "", ready: true };
          socket.emit(LESSON_SOCKET_EVENTS.VIDEO_READY, {
            sessionId,
            clipIds: [],
            bufferedSeconds: 0,
          });
          setLocalReady(true);
        }, EMPTY_READY_GRACE_MS);
        return () => clearTimeout(id);
      }
      if (!clipChanged && lastEmitRef.current.ready && lastEmitRef.current.key === "") {
        return;
      }
      if (!socket?.connected || !sessionId) return;
      lastEmitRef.current = { key: "", ready: true };
      socket.emit(LESSON_SOCKET_EVENTS.VIDEO_READY, {
        sessionId,
        clipIds: [],
        bufferedSeconds: 0,
      });
      setLocalReady(true);
      return;
    }
    if (clipChanged || !lastEmitRef.current.ready) {
      emitLoading();
    }
  }, [
    clipKey,
    bothInLesson,
    selectedClips.length,
    emitLoading,
    socket,
    sessionId,
    expectSharedClips,
  ]);

  useEffect(() => {
    if (!socket) return;
    const onReconnect = () => {
      lastEmitRef.current = { key: clipKey, ready: false };
      lastBufferingAtRef.current = 0;
      setLocalReady(false);
      if (!bothInLesson) return;
      if (selectedClips.length) emitLoading();
    };
    // "reconnect" is a Manager event in socket.io-client v4 — it never fires on the Socket itself.
    socket.io.on("reconnect", onReconnect);
    return () => {
      socket.io.off("reconnect", onReconnect);
    };
  }, [socket, clipKey, bothInLesson, selectedClips.length, emitLoading]);

  const reportPaneStates = useCallback(
    (states: Array<{ ready: boolean; bufferedAhead?: number }>) => {
      if (!bothInLesson || !selectedClips.length) return;
      // Already ready for this clip set — ignore brief stalls (progressive MP4).
      if (lastEmitRef.current.ready && lastEmitRef.current.key === clipKey) {
        return;
      }
      const soft =
        timerStatus === "running" ||
        timerStatus === "paused" ||
        sessionPhase === LESSON_SESSION_PHASE.LIVE;
      const needed = Math.min(selectedClips.length, 2);
      const verdict = evaluatePaneStatesForReady({ states, needed, soft });
      if (!verdict.ok) {
        setLocalReady(false);
        lastEmitRef.current = {
          key: lastEmitRef.current.key,
          ready: false,
        };
        emitBuffering(verdict.bufferedAhead);
        return;
      }
      emitReady(verdict.minBufferedAhead);
    },
    [
      bothInLesson,
      selectedClips.length,
      clipKey,
      emitReady,
      emitBuffering,
      timerStatus,
      sessionPhase,
    ]
  );

  // Web parity: LIVE alone is not enough when clips are selected.
  // Require server same-clipKey bothVideoReady + local frame before unlock.
  const clipsInteractive = computeClipsInteractive({
    sessionPhaseLive: sessionPhase === LESSON_SESSION_PHASE.LIVE,
    clipKey,
    bothVideoReady,
    localReady,
  });

  return {
    sessionPhase,
    countdownEndsAt,
    countdownSecondsLeft:
      countdownSecondsLeft ??
      (sessionPhase === LESSON_SESSION_PHASE.COUNTDOWN
        ? LESSON_READY_COUNTDOWN_SECONDS
        : null),
    trainerVideoReady,
    traineeVideoReady,
    clipsInteractive,
    localReady,
    localBuffering,
    peerBuffering,
    reportPaneStates,
    reportMidPlayBuffering,
  };
}
