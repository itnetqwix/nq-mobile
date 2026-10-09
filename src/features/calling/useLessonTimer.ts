/**
 * useLessonTimer (mobile port)
 * ─────────────────────────────────────────────────────────────────────────────
 * RN port of `nq-frontend-main/app/components/video/hooks/useLessonTimer.js`.
 * The backend `lesson_timer` socket protocol is identical for web + mobile —
 * the only difference is the local 1-second tick uses `setInterval` exactly
 * like the web (RN exposes the same global).
 *
 * Events listened (server → client):
 *   LESSON_STATE_SYNC, TIMER_STARTED, LESSON_TIME_PAUSED, LESSON_TIME_RESUMED,
 *   LESSON_TIME_ENDED, LESSON_TIMER_ERROR
 *
 * Events emitted (client → server):
 *   LESSON_STATE_REQUEST, LESSON_TIMER_START_REQUEST,
 *   LESSON_TIMER_PAUSE_REQUEST, LESSON_TIMER_RESUME_REQUEST
 *
 * Trainer auto-start: once both peers are joined + a small client-side buffer
 * has elapsed, the trainer client requests `LESSON_TIMER_START_REQUEST` once.
 * Identical to the web auto-start to keep behaviour consistent across clients.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import { AccountType } from "../../constants/accountType";
import {
  computeFallbackRemainingSeconds,
  computeTimerRemainingAtTick,
  deriveDurationSeconds,
  shouldAutoStartInstantTimer,
  TIMER_BUFFER_SECONDS,
  type LessonTimerSessionInput,
} from "./lessonTimerLogic";

export type { LessonTimerSessionInput } from "./lessonTimerLogic";
export type LessonTimerStatus = "waiting" | "running" | "paused" | "ended";

const TIMER_EVENTS = {
  STATE_SYNC: "LESSON_STATE_SYNC",
  STARTED: "TIMER_STARTED",
  PAUSED: "LESSON_TIME_PAUSED",
  RESUMED: "LESSON_TIME_RESUMED",
  ENDED: "LESSON_TIME_ENDED",
  WARNING: "LESSON_TIME_WARNING",
  EXTENDED: "LESSON_TIMER_EXTENDED",
  ERROR: "LESSON_TIMER_ERROR",
  STATE_REQUEST: "LESSON_STATE_REQUEST",
  START_REQUEST: "LESSON_TIMER_START_REQUEST",
  PAUSE_REQUEST: "LESSON_TIMER_PAUSE_REQUEST",
  RESUME_REQUEST: "LESSON_TIMER_RESUME_REQUEST",
} as const;

export type LessonTimerSnapshot = {
  sessionId: string;
  startedAt: string | null;
  duration: number;
  remainingSeconds: number;
};

/** Snapshot of any in-flight paid extension request, pushed through
 *  `LESSON_STATE_SYNC` so a reconnecting client can rebuild its UI. */
export type PendingExtensionRequestSnapshot = {
  requestId: string;
  status: "pending" | "accepted" | "rejected" | "paid" | "cancelled" | "expired";
  minutes: number;
  amount: number;
  trainerNetCents?: number;
  chargeTotalCents?: number;
  sessionSubtotalCents?: number;
  quoteId?: string | null;
  requestedAt: string;
  expiresAt: string | null;
  requestedBy: string;
};

/** Who ended the lesson early and the reason they picked, from `LESSON_TIME_ENDED`.
 *  Null for a natural end at the booked window (nobody ended it). */
export type LessonEndedBy = {
  userId: string | null;
  role: "trainer" | "trainee" | null;
  reason: { code: string; text: string | null } | null;
};

/** Minimal shape of a booked-session row we read for the fallback countdown.
 *  Matches what the backend returns on `/sessions/*` lookups — every field is
 *  optional so we can degrade gracefully whatever the caller has in hand. */

type Args = {
  socket: Socket | null;
  sessionId: string;
  bothUsersJoined: boolean;
  timerBufferElapsed: boolean;
  accountType: string | null;
  /** Optional booked-session row. When the backend TIMER_STARTED event hasn't
   *  arrived yet (slow socket, missing protocol on the deployed API, etc.) we
   *  derive a best-effort countdown from this for web parity. See
   *  `nq-frontend-main/app/components/portrait-calling/index.jsx` ~ line 2722. */
  session?: LessonTimerSessionInput;
  /** REST join-readiness snapshot — bootstrap display until socket sync arrives. */
  initialTimer?: {
    remainingSeconds: number;
    status: LessonTimerStatus;
  } | null;
  /** Server-scheduled 5/2/1/0.5 min warnings (authoritative when connected). */
  onServerTimeWarning?: (kind: "five" | "two" | "one" | "thirty") => void;
};

export function useLessonTimer({
  socket,
  sessionId,
  bothUsersJoined,
  timerBufferElapsed,
  accountType,
  session,
  initialTimer,
  onServerTimeWarning,
}: Args) {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fallbackIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const bothJoinedAtRef = useRef<number | null>(null);
  const autoStartedRef = useRef(false);
  const [authoritativeTimer, setAuthoritativeTimer] =
    useState<LessonTimerSnapshot | null>(null);
  const [status, setStatus] = useState<LessonTimerStatus>("waiting");
  const [participantsConnected, setParticipantsConnected] = useState(false);
  const [trainerConnectedFromState, setTrainerConnectedFromState] = useState<
    boolean | null
  >(null);
  const [traineeConnectedFromState, setTraineeConnectedFromState] = useState<
    boolean | null
  >(null);
  const [retryToken, setRetryToken] = useState(0);
  const [fallbackRemainingSeconds, setFallbackRemainingSeconds] = useState<
    number | null
  >(null);
  /** Last `LESSON_TIME_PAUSED.reason` we received. Used by the meeting UI to
   *  distinguish a manual trainer pause from an extension-driven pause. */
  const [pauseReason, setPauseReason] = useState<string | null>(null);
  const [pendingExtensionRequest, setPendingExtensionRequest] =
    useState<PendingExtensionRequestSnapshot | null>(null);
  const [endedBy, setEndedBy] = useState<LessonEndedBy | null>(null);
  /** Local deadline (ms) of the post-0:00 extension grace, derived from the
   *  server's seconds-remaining at receipt so client clock skew cannot skew it. */
  const [graceDeadline, setGraceDeadline] = useState<number | null>(null);
  const [graceSecondsLeft, setGraceSecondsLeft] = useState<number | null>(null);

  const stopInterval = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startCountdownFromRemaining = useCallback(
    ({
      sessionId: sid,
      duration,
      remainingSeconds,
      startedAt = null,
    }: {
      sessionId: string;
      duration: number;
      remainingSeconds: number;
      startedAt?: string | null;
    }) => {
      if (!sid || duration <= 0) return;
      stopInterval();
      const baseRemaining = Math.max(0, Math.floor(remainingSeconds));
      const tickStart = Date.now();
      setAuthoritativeTimer({
        sessionId: sid,
        startedAt,
        duration,
        remainingSeconds: baseRemaining,
      });
      intervalRef.current = setInterval(() => {
        const current = computeTimerRemainingAtTick({
          baseRemainingSeconds: baseRemaining,
          tickStartMs: tickStart,
          nowMs: Date.now(),
        });
        setAuthoritativeTimer((prev) =>
          prev
            ? { ...prev, remainingSeconds: current }
            : {
                sessionId: sid,
                startedAt,
                duration,
                remainingSeconds: current,
              }
        );
        if (current <= 0) stopInterval();
      }, 1000);
    },
    [stopInterval]
  );

  const startLessonTimer = useCallback(
    ({
      sessionId: sid,
      startedAt,
      duration,
      remainingSeconds,
    }: {
      sessionId: string;
      startedAt: string | null | undefined;
      duration: number;
      remainingSeconds?: number;
    }) => {
      if (!sid || !duration) return;
      stopInterval();

      const remainingAtStart =
        typeof remainingSeconds === "number" && remainingSeconds >= 0
          ? Math.floor(remainingSeconds)
          : Math.floor(duration);
      const baseRemaining = startedAt
        ? Math.max(
            0,
            Math.floor(
              remainingAtStart -
                (Date.now() - new Date(startedAt).getTime()) / 1000
            )
          )
        : remainingAtStart;

      startCountdownFromRemaining({
        sessionId: sid,
        duration,
        remainingSeconds: baseRemaining,
        startedAt: startedAt ?? null,
      });
    },
    [startCountdownFromRemaining, stopInterval]
  );

  const requestStart = useCallback(() => {
    socket?.emit(TIMER_EVENTS.START_REQUEST, { sessionId });
  }, [socket, sessionId]);
  const requestPause = useCallback(() => {
    socket?.emit(TIMER_EVENTS.PAUSE_REQUEST, { sessionId });
  }, [socket, sessionId]);
  const requestResume = useCallback(() => {
    socket?.emit(TIMER_EVENTS.RESUME_REQUEST, { sessionId });
  }, [socket, sessionId]);

  useEffect(() => {
    if (!socket || !sessionId) return;
    const matches = (data: any) => data && String(data.sessionId) === String(sessionId);

    const handleStateSync = (state: any) => {
      if (!matches(state)) return;
      const {
        status: s,
        startedAt,
        duration,
        remainingSeconds,
        trainerConnected,
        traineeConnected,
        pauseReason: nextPauseReason,
        pendingExtensionRequest: nextPending,
      } = state;
      setStatus(s || "waiting");
      setGraceDeadline(
        s === "paused" && typeof state.graceRemainingSeconds === "number"
          ? Date.now() + state.graceRemainingSeconds * 1000
          : null
      );
      if (typeof trainerConnected === "boolean") {
        setTrainerConnectedFromState(trainerConnected);
      }
      if (typeof traineeConnected === "boolean") {
        setTraineeConnectedFromState(traineeConnected);
      }
      setParticipantsConnected(!!trainerConnected && !!traineeConnected);

      if (s === "paused") {
        setPauseReason(nextPauseReason ?? null);
      } else if (s === "running") {
        setPauseReason(null);
      }
      if (nextPending !== undefined) {
        setPendingExtensionRequest(
          nextPending as PendingExtensionRequestSnapshot | null
        );
      }

      if (s === "running" && startedAt && duration) {
        startLessonTimer({ sessionId, startedAt, duration, remainingSeconds });
      } else if (
        s === "running" &&
        typeof remainingSeconds === "number" &&
        remainingSeconds >= 0
      ) {
        // Socket sync sometimes omits startedAt — still tick from remainingSeconds.
        startCountdownFromRemaining({
          sessionId,
          duration: duration || remainingSeconds,
          remainingSeconds,
          startedAt: startedAt ?? null,
        });
      } else if (s === "paused") {
        stopInterval();
        setAuthoritativeTimer({
          sessionId,
          startedAt: null,
          duration: duration || remainingSeconds || 0,
          remainingSeconds: Math.max(0, Math.floor(remainingSeconds || 0)),
        });
      } else if (s === "ended") {
        stopInterval();
        setAuthoritativeTimer({
          sessionId,
          startedAt: null,
          duration: duration || 0,
          remainingSeconds: 0,
        });
      }
    };

    const handleStarted = (data: any) => {
      if (!matches(data)) return;
      setGraceDeadline(null);
      setStatus("running");
      if (data.startedAt && data.duration) {
        startLessonTimer({
          sessionId,
          startedAt: data.startedAt,
          duration: data.duration,
          remainingSeconds: data.remainingSeconds,
        });
      } else if (
        typeof data.remainingSeconds === "number" &&
        data.remainingSeconds >= 0
      ) {
        startCountdownFromRemaining({
          sessionId,
          duration: data.duration || data.remainingSeconds,
          remainingSeconds: data.remainingSeconds,
          startedAt: data.startedAt ?? null,
        });
      } else {
        socket.emit(TIMER_EVENTS.STATE_REQUEST, { sessionId });
      }
    };

    const handlePaused = (data: any) => {
      if (!matches(data)) return;
      setStatus("paused");
      setPauseReason(data?.reason ?? null);
      setGraceDeadline(
        typeof data?.graceRemainingSeconds === "number"
          ? Date.now() + data.graceRemainingSeconds * 1000
          : null
      );
      stopInterval();
      setAuthoritativeTimer((prev) => ({
        sessionId,
        startedAt: null,
        duration: prev?.duration || data.duration || 0,
        remainingSeconds: Math.max(0, Math.floor(data.remainingSeconds || 0)),
      }));
    };

    const handleResumed = (data: any) => {
      if (!matches(data)) return;
      setGraceDeadline(null);
      setStatus("running");
      setPauseReason(null);
      startLessonTimer({
        sessionId,
        startedAt: data.startedAt,
        duration: data.duration,
        remainingSeconds: data.remainingSeconds,
      });
    };

    const handleEnded = (data: any) => {
      if (!matches(data)) return;
      setGraceDeadline(null);
      setStatus("ended");
      const endedByUserId = data?.endedByUserId ? String(data.endedByUserId) : null;
      if (endedByUserId || data?.endReason) {
        setEndedBy({
          userId: endedByUserId,
          role:
            data?.endedByRole === "trainer" || data?.endedByRole === "trainee"
              ? data.endedByRole
              : null,
          reason: data?.endReason?.code
            ? {
                code: String(data.endReason.code),
                text: data.endReason.text ? String(data.endReason.text) : null,
              }
            : null,
        });
      }
      stopInterval();
      setAuthoritativeTimer((prev) => ({
        sessionId,
        startedAt: null,
        duration: prev?.duration || 0,
        remainingSeconds: 0,
      }));
    };

    const handleExtended = (data: any) => {
      if (!matches(data)) return;
      setGraceDeadline(null);
      setStatus("running");
      setPauseReason(null);
      setPendingExtensionRequest(null);
      if (data.startedAt != null && data.duration != null) {
        startLessonTimer({
          sessionId,
          startedAt: data.startedAt ?? new Date().toISOString(),
          duration: data.duration,
          remainingSeconds: data.remainingSeconds,
        });
      } else if (typeof data.remainingSeconds === "number") {
        startLessonTimer({
          sessionId,
          startedAt: new Date().toISOString(),
          duration: data.duration ?? data.remainingSeconds,
          remainingSeconds: data.remainingSeconds,
        });
      }
    };

    const handleTimerError = (_data: any) => {
      autoStartedRef.current = false;
      setTimeout(() => setRetryToken((t) => t + 1), 2000);
    };

    const handleWarning = (data: any) => {
      if (!matches(data)) return;
      const kind = data?.kind;
      if (kind === "five" || kind === "two" || kind === "one" || kind === "thirty") {
        onServerTimeWarning?.(kind);
      }
    };

    /** Mobile sockets churn on background/foreground — re-emit the state
     *  request every time we (re)connect so we don't sit on a stale timer. */
    const handleReconnect = () => {
      socket.emit(TIMER_EVENTS.STATE_REQUEST, { sessionId });
    };

    socket.emit(TIMER_EVENTS.STATE_REQUEST, { sessionId });
    socket.on(TIMER_EVENTS.STATE_SYNC, handleStateSync);
    socket.on(TIMER_EVENTS.STARTED, handleStarted);
    socket.on(TIMER_EVENTS.PAUSED, handlePaused);
    socket.on(TIMER_EVENTS.RESUMED, handleResumed);
    socket.on(TIMER_EVENTS.ENDED, handleEnded);
    socket.on(TIMER_EVENTS.WARNING, handleWarning);
    socket.on(TIMER_EVENTS.EXTENDED, handleExtended);
    socket.on(TIMER_EVENTS.ERROR, handleTimerError);
    socket.on("connect", handleReconnect);
    socket.on("reconnect", handleReconnect);

    return () => {
      socket.off(TIMER_EVENTS.STATE_SYNC, handleStateSync);
      socket.off(TIMER_EVENTS.STARTED, handleStarted);
      socket.off(TIMER_EVENTS.PAUSED, handlePaused);
      socket.off(TIMER_EVENTS.RESUMED, handleResumed);
      socket.off(TIMER_EVENTS.ENDED, handleEnded);
      socket.off(TIMER_EVENTS.WARNING, handleWarning);
      socket.off(TIMER_EVENTS.EXTENDED, handleExtended);
      socket.off(TIMER_EVENTS.ERROR, handleTimerError);
      socket.off("connect", handleReconnect);
      socket.off("reconnect", handleReconnect);
      stopInterval();
    };
  }, [
    socket,
    sessionId,
    startLessonTimer,
    startCountdownFromRemaining,
    stopInterval,
    onServerTimeWarning,
  ]);

  /** Tick the grace countdown once a second while the lesson is held at 0:00. */
  useEffect(() => {
    if (graceDeadline == null) {
      setGraceSecondsLeft(null);
      return;
    }
    const tick = () =>
      setGraceSecondsLeft(Math.max(0, Math.ceil((graceDeadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [graceDeadline]);

  /** Bootstrap from join-readiness REST snapshot until the socket catches up. */
  useEffect(() => {
    if (authoritativeTimer?.remainingSeconds != null) return;
    if (!initialTimer) return;
    const snapStatus = initialTimer.status;
    const snapRemaining = Math.floor(initialTimer.remainingSeconds);
    if (snapRemaining < 0) return;
    if (snapStatus === "running" && snapRemaining > 0) {
      setStatus("running");
      startCountdownFromRemaining({
        sessionId,
        duration: snapRemaining,
        remainingSeconds: snapRemaining,
      });
    } else if (snapStatus === "paused") {
      setStatus("paused");
      setAuthoritativeTimer({
        sessionId,
        startedAt: null,
        duration: snapRemaining,
        remainingSeconds: snapRemaining,
      });
    } else if (snapStatus === "ended") {
      setStatus("ended");
      setAuthoritativeTimer({
        sessionId,
        startedAt: null,
        duration: 0,
        remainingSeconds: 0,
      });
    }
  }, [
    authoritativeTimer?.remainingSeconds,
    initialTimer,
    sessionId,
    startCountdownFromRemaining,
  ]);

  useEffect(() => {
    if (!socket || !sessionId) return;
    const id = setInterval(() => {
      if (socket.connected) socket.emit(TIMER_EVENTS.STATE_REQUEST, { sessionId });
    }, 10_000);
    return () => clearInterval(id);
  }, [socket, sessionId]);

  useEffect(() => {
    autoStartedRef.current = false;
  }, [sessionId]);

  /** Instant lessons: trainer may request start once both are in (backend also auto-starts).
   *  Scheduled lessons: trainer starts manually unless backend auto-starts (late trainee). */
  useEffect(() => {
    const isTrainer = accountType === AccountType.TRAINER;
    if (
      !shouldAutoStartInstantTimer({
        isTrainer,
        isInstant: !!session?.is_instant,
        socketConnected: !!(socket?.connected && sessionId),
        bothJoined: !!(bothUsersJoined || participantsConnected),
        timerBufferElapsed,
        status,
        hasAuthoritativeRemaining: authoritativeTimer?.remainingSeconds != null,
        alreadyAutoStarted: autoStartedRef.current,
      })
    ) {
      return;
    }
    autoStartedRef.current = true;
    requestStart();
  }, [
    accountType,
    session?.is_instant,
    socket,
    sessionId,
    bothUsersJoined,
    participantsConnected,
    timerBufferElapsed,
    status,
    authoritativeTimer?.remainingSeconds,
    requestStart,
    retryToken,
  ]);

  /** Track the moment both users joined — used as the local fallback anchor
   *  so the fallback countdown lines up with the trainer-auto-start path. */
  useEffect(() => {
    if (bothUsersJoined && bothJoinedAtRef.current == null) {
      bothJoinedAtRef.current = Date.now();
    } else if (!bothUsersJoined) {
      bothJoinedAtRef.current = null;
    }
  }, [bothUsersJoined]);

  /** Local fallback countdown. Mirrors the web behaviour at
   *  `portrait-calling/index.jsx` (~line 2722): only runs when the backend
   *  TIMER_STARTED event has NOT yet given us authoritative seconds, both
   *  peers are present, and the 5s buffer has elapsed. The authoritative
   *  socket value always wins the moment it arrives. */
  useEffect(() => {
    const stopFallback = () => {
      if (fallbackIntervalRef.current) {
        clearInterval(fallbackIntervalRef.current);
        fallbackIntervalRef.current = null;
      }
    };

    if (authoritativeTimer?.remainingSeconds != null) {
      stopFallback();
      setFallbackRemainingSeconds(null);
      return stopFallback;
    }
    if (!bothUsersJoined || !timerBufferElapsed) {
      stopFallback();
      setFallbackRemainingSeconds(null);
      return stopFallback;
    }
    const durationSeconds = deriveDurationSeconds(session ?? null);
    if (!durationSeconds || durationSeconds <= 0) {
      stopFallback();
      setFallbackRemainingSeconds(null);
      return stopFallback;
    }

    const anchor =
      (bothJoinedAtRef.current ?? Date.now()) + TIMER_BUFFER_SECONDS * 1000;

    const tick = () => {
      const remaining = computeFallbackRemainingSeconds({
        durationSeconds,
        bothJoinedAtMs: anchor - TIMER_BUFFER_SECONDS * 1000,
        nowMs: Date.now(),
      });
      setFallbackRemainingSeconds(remaining);
      if (remaining <= 0) stopFallback();
    };
    tick();
    fallbackIntervalRef.current = setInterval(tick, 1000);
    return stopFallback;
  }, [
    session,
    bothUsersJoined,
    timerBufferElapsed,
    authoritativeTimer?.remainingSeconds,
  ]);

  const authoritativeRemaining = authoritativeTimer?.remainingSeconds ?? null;
  const effectiveRemaining =
    authoritativeRemaining != null ? authoritativeRemaining : fallbackRemainingSeconds;

  const bothConnectedFromSync =
    participantsConnected ||
    (trainerConnectedFromState != null &&
      traineeConnectedFromState != null &&
      trainerConnectedFromState &&
      traineeConnectedFromState);

  return {
    /** What the UI should render — authoritative socket value when available,
     *  otherwise the local fallback we derived from session start/end. */
    remainingSeconds: effectiveRemaining,
    /** True while we're displaying the local fallback (no authoritative
     *  value yet). UIs can show a subtle "syncing…" hint. */
    isAuthoritative: authoritativeRemaining != null,
    status,
    authoritativeTimer,
    participantsConnected,
    trainerConnected: trainerConnectedFromState,
    traineeConnected: traineeConnectedFromState,
    bothConnectedFromSync,
    pauseReason,
    /** Seconds until the held-at-0:00 lesson ends unless extended; null when not in grace. */
    graceSecondsLeft,
    pendingExtensionRequest,
    endedBy,
    requestStart,
    requestPause,
    requestResume,
  };
}
