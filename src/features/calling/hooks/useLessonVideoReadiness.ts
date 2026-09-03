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

const MIN_BUFFER_SECONDS = 2.5;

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
  reportPaneStates: (
    states: Array<{ ready: boolean; bufferedAhead?: number }>
  ) => void;
};

type Args = {
  socket: Socket | null;
  sessionId: string;
  selectedClips: ClipRecord[];
  bothInLesson: boolean;
  timerStatus?: string | null;
  /** Booking/request already attached clips. Empty request → skip video wait. */
  expectSharedClips?: boolean;
};

export function useLessonVideoReadiness({
  socket,
  sessionId,
  selectedClips,
  bothInLesson,
  timerStatus,
  expectSharedClips = false,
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
  const [localReady, setLocalReady] = useState(false);

  const lastEmitRef = useRef<{ key: string; ready: boolean }>({
    key: "",
    ready: false,
  });
  const lastBufferingAtRef = useRef(0);
  const clipKey = useMemo(() => clipKeyOf(selectedClips), [selectedClips]);

  useEffect(() => {
    if (!socket || !sessionId) return;

    const onPhase = (payload: {
      sessionId?: string;
      sessionPhase?: string;
      countdownEndsAt?: number | null;
      trainerVideoReady?: boolean;
      traineeVideoReady?: boolean;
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
    };

    const onSync = (payload: {
      sessionId?: string;
      sessionPhase?: string;
      countdownEndsAt?: number | null;
      trainerVideoReady?: boolean;
      traineeVideoReady?: boolean;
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
    return () => {
      socket.off(LESSON_SOCKET_EVENTS.SESSION_PHASE, onPhase);
      socket.off(LESSON_SOCKET_EVENTS.STATE_SYNC, onSync);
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
    (bufferedSeconds?: number) => {
      if (!socket?.connected || !sessionId) return;
      const now = Date.now();
      if (now - lastBufferingAtRef.current < 2500) return;
      lastBufferingAtRef.current = now;
      const ids = selectedClips.map((c) => clipIdOf(c)).filter(Boolean);
      socket.emit(LESSON_SOCKET_EVENTS.VIDEO_BUFFERING, {
        sessionId,
        clipIds: ids,
        bufferedSeconds,
      });
    },
    [socket, sessionId, selectedClips]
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
      setLocalReady(true);
    },
    [socket, sessionId, selectedClips]
  );

  useEffect(() => {
    lastEmitRef.current = { key: clipKey, ready: false };
    lastBufferingAtRef.current = 0;
    setLocalReady(false);
    if (!bothInLesson) return;
    if (!selectedClips.length) {
      const emitEmptyReady = () => {
        if (!socket?.connected || !sessionId) return;
        lastEmitRef.current = { key: "", ready: true };
        socket.emit(LESSON_SOCKET_EVENTS.VIDEO_READY, {
          sessionId,
          clipIds: [],
          bufferedSeconds: 0,
        });
        setLocalReady(true);
      };
      if (!expectSharedClips) {
        emitEmptyReady();
        return;
      }
      const id = setTimeout(emitEmptyReady, 12_000);
      return () => clearTimeout(id);
    }
    emitLoading();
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
    socket.on("reconnect", onReconnect);
    return () => {
      socket.off("reconnect", onReconnect);
    };
  }, [socket, clipKey, bothInLesson, selectedClips.length, emitLoading]);

  const reportPaneStates = useCallback(
    (states: Array<{ ready: boolean; bufferedAhead?: number }>) => {
      if (!bothInLesson || !selectedClips.length) return;
      // Already ready for this clip set — ignore brief stalls (progressive MP4).
      if (lastEmitRef.current.ready && lastEmitRef.current.key === clipKey) {
        return;
      }
      const needed = Math.min(selectedClips.length, 2);
      let minBuf = Infinity;
      for (let i = 0; i < needed; i += 1) {
        const s = states[i];
        if (!s?.ready) {
          setLocalReady(false);
          lastEmitRef.current = {
            key: lastEmitRef.current.key,
            ready: false,
          };
          emitBuffering(s?.bufferedAhead ?? 0);
          return;
        }
        minBuf = Math.min(minBuf, s.bufferedAhead ?? MIN_BUFFER_SECONDS);
      }
      emitReady(Number.isFinite(minBuf) ? minBuf : MIN_BUFFER_SECONDS);
    },
    [bothInLesson, selectedClips.length, clipKey, emitReady, emitBuffering]
  );

  // Web parity: LIVE alone is not enough when clips are selected.
  // Require both peers + local to be ready before unlocking controls.
  const bothPeerReady = trainerVideoReady && traineeVideoReady;
  const clipsInteractive =
    sessionPhase === LESSON_SESSION_PHASE.LIVE &&
    (clipKey === "" || (bothPeerReady && localReady));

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
    reportPaneStates,
  };
}
