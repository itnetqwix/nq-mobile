import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  cancelSessionListQueries,
  invalidateSessionsNow,
  patchSessionInQueryCaches,
  removeSessionFromQueryCaches,
} from "../../lib/queryInvalidation";
import { queryKeys } from "../../lib/queryKeys";
import { haptics } from "../../lib/haptics";
import { useSocket } from "../socket/SocketContext";
import { useAuth } from "../auth/context/AuthContext";
import { AccountType } from "../../constants/accountType";
import {
  INSTANT_ACCEPT_WINDOW_MS,
  INSTANT_JOIN_AFTER_ACCEPT_MS,
  INSTANT_PHASE,
} from "../../lib/sessions/instantLessonConstants";
import { isInstantLesson, normalizeSessionStatus, resolveInstantLessonIds, sessionPartyRecord } from "../../lib/sessions/sessionUtils";
import { fetchMeetingSession } from "../home/api/homeApi";
import { isAxiosError } from "axios";
import { instantAcceptErrorMessage } from "./instantAcceptMessages";
import { INSTANT_LESSON_SOCKET as EVENTS } from "./instantLessonSocketEvents";
import {
  registerInstantLessonActionHandlers,
  registerInstantLessonHandlers,
  type InstantLessonIncomingPayload,
  type InstantLessonPhasePayload,
} from "./instantLessonBridge";
import {
  endAllInstantLessonCalls,
  endInstantLessonCall,
  shouldUseNativeIncomingCallUi,
} from "./instantLessonCallKeep";
import { presentNativeInstantLessonIncoming } from "./InstantLessonCallKeepBridge";
import {
  dismissInstantLessonIncomingCall,
  presentInstantLessonIncomingCall,
} from "./instantLessonIncomingNotifications";
import { consumeInstantLessonNotificationAction } from "./instantLessonPendingAction";
import { useInstantLessonRingtone } from "./useInstantLessonRingtone";
import {
  acceptInstantLessonRest,
  declineInstantLessonRest,
} from "./instantLessonRestApi";
import type { TraineeBooking, TrainerIncoming } from "./types";
export type { TraineeBooking, TrainerIncoming } from "./types";
import { store } from "../../store";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import {
  setTrainerIncoming as setTrainerIncomingAction,
  setTraineeBooking as setTraineeBookingAction,
  markDismissedLessonId,
} from "../../store/slices/instantLessonSlice";
import {
  selectTrainerIncoming,
  selectTraineeBooking,
  selectDismissedInstantLessonIds,
} from "../../store/selectors";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";

/** Resolve accept-window deadline from socket/push payloads (ms). */
function resolveIncomingExpiresAtMs(expiresAt: unknown): number {
  let ms =
    typeof expiresAt === "string"
      ? new Date(expiresAt).getTime()
      : typeof expiresAt === "number"
        ? expiresAt
        : NaN;
  // Guard unix-seconds mistaken for ms.
  if (Number.isFinite(ms) && ms > 0 && ms < 1e12) ms *= 1000;
  if (!Number.isFinite(ms)) return Date.now() + INSTANT_ACCEPT_WINDOW_MS;
  // Late delivery / minor clock skew: keep a short respond window.
  if (ms <= Date.now() && Date.now() - ms < INSTANT_ACCEPT_WINDOW_MS) {
    return Date.now() + Math.min(30_000, INSTANT_ACCEPT_WINDOW_MS);
  }
  return ms;
}

type InstantLessonContextValue = {
  trainerIncoming: TrainerIncoming | null;
  traineeBooking: TraineeBooking | null;
  acceptRequest: () => Promise<void>;
  declineRequest: () => void;
  expireRequest: () => void;
  startBooking: (
    booking: Omit<TraineeBooking, "step"> & { durationMinutes?: number; acceptDeadlineAt?: number }
  ) => void;
  cancelBooking: () => void;
  clearTraineeBooking: () => void;
  minimizeBooking: () => void;
  restoreBooking: () => void;
  joinAcceptedLesson: () => void;
  joinTrainerLesson: () => void;
  minimizeTrainerAccepted: () => void;
  restoreTrainerAccepted: () => void;
  restoreTrainerIncoming: () => void;
  minimizeTrainerIncoming: () => void;
  clearTrainerIncoming: () => void;
  focusTrainerRequestFromSession: (session: Record<string, unknown>) => void;
  restoreTraineeFlowFromSession: (
    session: Record<string, unknown>,
    step: "waiting" | "accepted"
  ) => void;
  acceptInstantSession: (
    session: Record<string, unknown>,
    opts?: { inline?: boolean }
  ) => Promise<void>;
  declineInstantSession: (session: Record<string, unknown>) => Promise<void>;
  /** Accept failure shown inside the trainer modal (iOS alerts open beneath FullWindowOverlay). */
  acceptError: string | null;
};

const InstantLessonContext = createContext<InstantLessonContextValue>({
  trainerIncoming: null,
  traineeBooking: null,
  acceptRequest: async () => {},
  declineRequest: () => {},
  expireRequest: () => {},
  startBooking: () => {},
  cancelBooking: () => {},
  clearTraineeBooking: () => {},
  minimizeBooking: () => {},
  restoreBooking: () => {},
  joinAcceptedLesson: () => {},
  joinTrainerLesson: () => {},
  minimizeTrainerAccepted: () => {},
  restoreTrainerAccepted: () => {},
  restoreTrainerIncoming: () => {},
  minimizeTrainerIncoming: () => {},
  clearTrainerIncoming: () => {},
  focusTrainerRequestFromSession: () => {},
  restoreTraineeFlowFromSession: () => {},
  acceptInstantSession: async () => {},
  declineInstantSession: async () => {},
  acceptError: null,
});

export function InstantLessonProvider({
  children,
  onNavigateToMeeting,
}: {
  children: React.ReactNode;
  onNavigateToMeeting: (lessonId: string, options?: { skipLobby?: boolean }) => void;
}) {
  const { socket } = useSocket();
  const queryClient = useQueryClient();
  const { user, status: authStatus, accountType } = useAuth();
  const dispatch = useAppDispatch();
  const trainerIncoming = useAppSelector(selectTrainerIncoming);
  const traineeBooking = useAppSelector(selectTraineeBooking);
  const dismissedLessonIds = useAppSelector(selectDismissedInstantLessonIds);

  // ponytail: read Redux via getState — React closure prev was stale in socket
  // handlers and wiped the accept modal (flash) / post-accept join UI.
  const setTrainerIncoming = useCallback(
    (
      arg:
        | TrainerIncoming
        | null
        | ((prev: TrainerIncoming | null) => TrainerIncoming | null)
    ) => {
      const prev = store.getState().instantLesson.trainerIncoming;
      const next = typeof arg === "function" ? arg(prev) : arg;
      if (next === prev) return;
      dispatch(setTrainerIncomingAction(next));
    },
    [dispatch]
  );

  const setTraineeBooking = useCallback(
    (
      arg:
        | TraineeBooking
        | null
        | ((prev: TraineeBooking | null) => TraineeBooking | null)
    ) => {
      const prev = store.getState().instantLesson.traineeBooking;
      const next = typeof arg === "function" ? arg(prev) : arg;
      if (next === prev) return;
      dispatch(setTraineeBookingAction(next));
    },
    [dispatch]
  );
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingInstantRequestRef = useRef<Record<string, unknown> | null>(null);
  const traineeAutoMeetingLessonRef = useRef<string | null>(null);
  const trainerAutoMeetingLessonRef = useRef<string | null>(null);
  const traineeNavSuppressLessonRef = useRef<string | null>(null);
  const trainerNavSuppressLessonRef = useRef<string | null>(null);
  const traineeNavSuppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trainerNavSuppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acceptInFlightRef = useRef(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const { startRinging, stopRinging } = useInstantLessonRingtone();

  const userId = user ? String((user as any)?._id ?? (user as any)?.id ?? "") : "";

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const suppressRestoreWhileNavigating = useCallback(
    (audience: "trainer" | "trainee", lessonId: string) => {
      const ref =
        audience === "trainer"
          ? trainerNavSuppressLessonRef
          : traineeNavSuppressLessonRef;
      const timerRef =
        audience === "trainer"
          ? trainerNavSuppressTimerRef
          : traineeNavSuppressTimerRef;
      ref.current = lessonId;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        if (ref.current === lessonId) ref.current = null;
        timerRef.current = null;
      }, 8_000);
    },
    []
  );

  const invalidateSessionLists = useCallback(() => {
    invalidateSessionsNow(queryClient);
  }, [queryClient]);

  const applyInstantAcceptToSessionCache = useCallback(
    (lessonId: string, joinMs: number) => {
      const acceptedAt = new Date().toISOString();
      patchSessionInQueryCaches(queryClient, lessonId, {
        status: "confirmed",
        accepted_at: acceptedAt,
        instant_phase: INSTANT_PHASE.PENDING_JOIN,
        join_deadline_at: new Date(joinMs).toISOString(),
      });
    },
    [queryClient]
  );

  const scheduleExpiry = useCallback(
    (deadlineMs: number, onFire: () => void) => {
      clearExpiryTimer();
      const ms = Math.max(0, deadlineMs - Date.now());
      expiryTimerRef.current = setTimeout(onFire, ms);
    },
    [clearExpiryTimer]
  );

  useEffect(() => {
    if (authStatus === "signedIn") return;
    clearExpiryTimer();
    pendingInstantRequestRef.current = null;
    traineeAutoMeetingLessonRef.current = null;
    trainerAutoMeetingLessonRef.current = null;
    void endAllInstantLessonCalls();
    setTrainerIncoming(null);
    setTraineeBooking(null);
  }, [authStatus, clearExpiryTimer]);

  useEffect(() => {
    if (!socket || !pendingInstantRequestRef.current) return;
    const payload = pendingInstantRequestRef.current;
    pendingInstantRequestRef.current = null;
    socket.emit(EVENTS.REQUEST, payload);
  }, [socket]);

  useEffect(() => {
    if (!traineeBooking) traineeAutoMeetingLessonRef.current = null;
  }, [traineeBooking]);

  useEffect(() => {
    if (!trainerIncoming) trainerAutoMeetingLessonRef.current = null;
  }, [trainerIncoming]);

  const trainerIncomingLessonId = trainerIncoming?.lessonId ?? null;
  useEffect(() => {
    setAcceptError(null);
  }, [trainerIncomingLessonId]);

  const markLessonDismissed = useCallback(
    (lessonId: string) => {
      if (lessonId) dispatch(markDismissedLessonId(String(lessonId)));
    },
    [dispatch]
  );

  const applyIncomingRequest = useCallback(
    (payload: InstantLessonIncomingPayload) => {
      // Incoming Accept UI is expert-only — Enthu waits; never show Accept there.
      if (accountType !== AccountType.TRAINER) return;
      // Read Redux directly so socket listeners don't re-subscribe on every dismiss.
      const { dismissedLessonIds: dismissed, trainerIncoming: current } =
        store.getState().instantLesson;
      if (dismissed.includes(String(payload.lessonId))) return;
      // Push (foreground) and socket both deliver the same request — apply once.
      if (current && String(current.lessonId) === String(payload.lessonId)) return;
      const expiresAt = resolveIncomingExpiresAtMs(payload.expiresAt);
      clearExpiryTimer();
      setTrainerIncoming({
        lessonId: payload.lessonId,
        coachId: payload.coachId,
        traineeId: String(payload.traineeId || payload.traineeInfo?._id || ""),
        traineeInfo: payload.traineeInfo,
        expiresAt,
        step: "incoming",
        minimized: false,
        duration: payload.duration,
        lessonType: payload.lessonType,
        trainerNetMinor: payload.trainerNetMinor,
        currency: payload.currency,
      });
      haptics.heavy();
      scheduleExpiry(expiresAt, () => {
        void dismissInstantLessonIncomingCall(payload.lessonId);
        void endInstantLessonCall(payload.lessonId);
        setTrainerIncoming((prev) =>
          prev && String(prev.lessonId) === String(payload.lessonId) ? null : prev
        );
      });

      void (async () => {
        // Always try the system call UI (CallKit / ConnectionService). Docs: foreground
        // socket + native CallKeep/ringtone — skipping when active silenced trainers.
        const nativeShown = await presentNativeInstantLessonIncoming(payload);
        if (!nativeShown) {
          void startRinging();
          // High-priority notification is for background / lock screen only.
          if (AppState.currentState !== "active") {
            void presentInstantLessonIncomingCall(payload);
          }
        } else {
          void stopRinging();
        }
      })();
    },
    [
      accountType,
      clearExpiryTimer,
      scheduleExpiry,
      startRinging,
      stopRinging,
      setTrainerIncoming,
    ]
  );

  /** Leftover expert Accept UI must not stick on Enthusiast sessions. */
  useEffect(() => {
    if (accountType === AccountType.TRAINEE || accountType === "Trainee") {
      if (trainerIncoming) setTrainerIncoming(null);
    }
  }, [accountType, trainerIncoming, setTrainerIncoming]);

  useEffect(() => {
    registerInstantLessonHandlers({ onIncomingRequest: applyIncomingRequest });
  }, [applyIncomingRequest]);

  useEffect(() => {
    if (!socket) return;

    const handleRequest = (payload: any) => {
      const {
        lessonId,
        coachId,
        traineeId,
        traineeInfo,
        expiresAt,
        duration,
        lessonType,
        trainerNetMinor,
        currency,
      } = payload;
      const net = Number(trainerNetMinor);
      applyIncomingRequest({
        lessonId: String(lessonId),
        coachId: String(coachId),
        traineeId: String(traineeId),
        traineeInfo: traineeInfo ?? {
          _id: String(traineeId),
          fullname: "Enthusiast",
        },
        expiresAt: resolveIncomingExpiresAtMs(expiresAt),
        duration,
        lessonType,
        ...(Number.isFinite(net) ? { trainerNetMinor: net } : {}),
        ...(typeof currency === "string" && currency ? { currency } : {}),
      });
    };

    const handleAccept = (payload: any) => {
      const { lessonId, joinDeadlineAt } = payload || {};
      const joinMs = joinDeadlineAt
        ? new Date(joinDeadlineAt).getTime()
        : Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;
      if (lessonId) {
        applyInstantAcceptToSessionCache(String(lessonId), joinMs);
        invalidateSessionLists();
      }
      setTraineeBooking((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        haptics.success();
        return {
          ...prev,
          step: "accepted" as const,
          minimized: false,
          joinDeadlineAt: joinMs,
        };
      });
    };

    const applyPhase = (payload: InstantLessonPhasePayload) => {
      const { lessonId, phase, refundReason, joinDeadlineAt, coachId, traineeId } = payload || {};
      const phaseLower = String(phase ?? "").toLowerCase();

      if (phaseLower === "cancelled") {
        invalidateSessionLists();
        if (lessonId) void endInstantLessonCall(String(lessonId));
        setTraineeBooking((prev) => {
          if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
          return {
            ...prev,
            step: refundReason === "declined" ? ("declined" as const) : ("expired" as const),
            minimized: false,
          };
        });
        setTrainerIncoming((prev) => {
          if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
          return null;
        });
        return;
      }

      if (phaseLower === "pending_join" && lessonId) {
        const joinMs = joinDeadlineAt
          ? new Date(String(joinDeadlineAt)).getTime()
          : Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;
        if (Number.isFinite(joinMs)) {
          applyInstantAcceptToSessionCache(String(lessonId), joinMs);
          invalidateSessionLists();
          setTraineeBooking((prev) => {
            if (prev && String(prev.lessonId) !== String(lessonId)) return prev;
            return {
              lessonId: String(lessonId),
              coachId: String(coachId ?? prev?.coachId ?? ""),
              traineeId: String(traineeId ?? prev?.traineeId ?? userId),
              trainerName: prev?.trainerName ?? "Expert",
              step: "accepted" as const,
              joinDeadlineAt: joinMs,
              minimized: false,
            };
          });
          setTrainerIncoming((prev) => {
            if (prev && String(prev.lessonId) !== String(lessonId)) return prev;
            const base = prev ?? {
              lessonId: String(lessonId),
              coachId: String(coachId ?? ""),
              traineeId: String(traineeId ?? ""),
              traineeInfo: {
                _id: String(traineeId ?? ""),
                fullname: "Enthusiast",
              },
              expiresAt: joinMs,
              step: "incoming" as const,
              minimized: false,
            };
            return {
              ...base,
              step: "accepted",
              joinDeadlineAt: joinMs,
              expiresAt: joinMs,
              minimized: false,
            };
          });
          scheduleExpiry(joinMs, () => {
            setTrainerIncoming((prev) =>
              prev && String(prev.lessonId) === String(lessonId) ? null : prev
            );
            setTraineeBooking((prev) => {
              if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
              return { ...prev, step: "expired" as const, minimized: false };
            });
          });
        }
        return;
      }

      if (phaseLower === "active" || phaseLower === "completed") {
        clearExpiryTimer();
        setTrainerIncoming((prev) => {
          if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
          return null;
        });
        if (phaseLower === "active") {
          setTraineeBooking((prev) => {
            if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
            return null;
          });
        }
        if (phaseLower === "completed") {
          setTraineeBooking((prev) => {
            if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
            return null;
          });
        }
      }
    };

    const handlePhase = (payload: InstantLessonPhasePayload) => {
      applyPhase(payload);
    };

    const handleDecline = (payload: any) => {
      const { lessonId } = payload || {};
      if (lessonId) markLessonDismissed(String(lessonId));
      setTraineeBooking((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        return { ...prev, step: "declined" as const, minimized: false };
      });
      setTrainerIncoming((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        return null;
      });
      invalidateSessionLists();
    };

    const handleExpire = (payload: any) => {
      const { lessonId } = payload || {};
      clearExpiryTimer();
      if (lessonId) {
        markLessonDismissed(String(lessonId));
        void endInstantLessonCall(String(lessonId));
      }
      setTrainerIncoming((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        return null;
      });
      setTraineeBooking((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        return { ...prev, step: "expired" as const, minimized: false };
      });
      invalidateSessionLists();
    };

    const handleTraineeCancelled = (payload: any) => {
      const { lessonId } = payload || {};
      clearExpiryTimer();
      if (lessonId) {
        markLessonDismissed(String(lessonId));
        void endInstantLessonCall(String(lessonId));
      }
      setTrainerIncoming((prev) => {
        if (!prev || String(prev.lessonId) !== String(lessonId)) return prev;
        return null;
      });
    };

    registerInstantLessonHandlers({
      onPhase: applyPhase,
      onIncomingRequest: applyIncomingRequest,
    });

    socket.on(EVENTS.REQUEST, handleRequest);
    socket.on(EVENTS.ACCEPT, handleAccept);
    socket.on(EVENTS.DECLINE, handleDecline);
    socket.on(EVENTS.EXPIRE, handleExpire);
    socket.on(EVENTS.PHASE, handlePhase);
    socket.on(EVENTS.TRAINEE_CANCELLED, handleTraineeCancelled);

    return () => {
      socket.off(EVENTS.REQUEST, handleRequest);
      socket.off(EVENTS.ACCEPT, handleAccept);
      socket.off(EVENTS.DECLINE, handleDecline);
      socket.off(EVENTS.EXPIRE, handleExpire);
      socket.off(EVENTS.PHASE, handlePhase);
      socket.off(EVENTS.TRAINEE_CANCELLED, handleTraineeCancelled);
    };
  }, [
    socket,
    clearExpiryTimer,
    scheduleExpiry,
    applyIncomingRequest,
    setTrainerIncoming,
    setTraineeBooking,
    markLessonDismissed,
    invalidateSessionLists,
    applyInstantAcceptToSessionCache,
    userId,
  ]);

  useEffect(() => {
    // Ring in-app when CallKeep isn't owning the incoming UI (e.g. Android flag off).
    if (
      trainerIncoming?.step === "incoming" &&
      !trainerIncoming.minimized &&
      !shouldUseNativeIncomingCallUi()
    ) {
      void startRinging();
      return;
    }
    void stopRinging();
  }, [trainerIncoming?.step, trainerIncoming?.minimized, startRinging, stopRinging]);

  // Opening the app from background: drop lock-screen notification; keep CallKit until
  // accept/decline so the system call UI stays the primary incoming surface.
  useEffect(() => {
    if (trainerIncoming?.step !== "incoming") return;
    const lessonId = trainerIncoming.lessonId;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      void dismissInstantLessonIncomingCall(lessonId);
    });
    return () => sub.remove();
  }, [trainerIncoming?.step, trainerIncoming?.lessonId]);

  const emitAccept = useCallback(
    (
      lessonId: string,
      coachId: string,
      traineeId: string,
      onOk?: (joinMs: number) => void,
      onFail?: (error: string, detail?: string) => void
    ) => {
      if (!socket?.connected) {
        onFail?.("not_connected");
        return;
      }
      void stopRinging();
      socket.emit(
        EVENTS.ACCEPT,
        { lessonId, coachId, traineeId },
        (response?: {
          ok?: boolean;
          joinDeadlineAt?: string | number;
          error?: string;
          message?: string;
        }) => {
          if (!response?.ok) {
            onFail?.(response?.error || "accept_failed", response?.message);
            return;
          }
          clearExpiryTimer();
          const joinMs = response.joinDeadlineAt
            ? new Date(response.joinDeadlineAt).getTime()
            : Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;
          haptics.success();
          onOk?.(joinMs);
        }
      );
    },
    [socket, clearExpiryTimer, stopRinging]
  );

  const expireRequest = useCallback(() => {
    if (!trainerIncoming || !socket) return;
    if (trainerIncoming.step === "incoming") {
      socket.emit(EVENTS.EXPIRE, {
        lessonId: trainerIncoming.lessonId,
        coachId: trainerIncoming.coachId,
        traineeId: trainerIncoming.traineeId,
      });
    }
    clearExpiryTimer();
    void stopRinging();
    void endInstantLessonCall(String(trainerIncoming.lessonId));
    setTrainerIncoming(null);
  }, [trainerIncoming, socket, clearExpiryTimer, stopRinging]);

  const joinTrainerLesson = useCallback(() => {
    if (!trainerIncoming || trainerIncoming.step !== "accepted") return;
    const lid = String(trainerIncoming.lessonId);
    if (trainerAutoMeetingLessonRef.current === lid) return;
    trainerAutoMeetingLessonRef.current = lid;
    suppressRestoreWhileNavigating("trainer", lid);
    clearExpiryTimer();
    void stopRinging();
    markLessonDismissed(lid);
    onNavigateToMeeting(lid, { skipLobby: true });
    setTrainerIncoming(null);
  }, [
    trainerIncoming,
    onNavigateToMeeting,
    clearExpiryTimer,
    stopRinging,
    markLessonDismissed,
    suppressRestoreWhileNavigating,
  ]);

  const minimizeTrainerAccepted = useCallback(() => {
    void stopRinging();
    setTrainerIncoming((prev) =>
      prev?.step === "accepted" ? { ...prev, minimized: true } : prev
    );
  }, [stopRinging]);

  const restoreTrainerAccepted = useCallback(() => {
    setTrainerIncoming((prev) =>
      prev?.step === "accepted" ? { ...prev, minimized: false } : prev
    );
  }, []);

  const restoreTrainerIncoming = useCallback(() => {
    setTrainerIncoming((prev) =>
      prev?.step === "incoming" ? { ...prev, minimized: false } : prev
    );
  }, []);

  const minimizeTrainerIncoming = useCallback(() => {
    void stopRinging();
    setTrainerIncoming((prev) =>
      prev?.step === "incoming" ? { ...prev, minimized: true } : prev
    );
  }, [stopRinging]);

  /** Dismiss UI only after accept/join flow — does not decline on the server */
  const clearTrainerIncoming = useCallback(() => {
    clearExpiryTimer();
    void stopRinging();
    setTrainerIncoming(null);
  }, [clearExpiryTimer, stopRinging]);

  const startBooking = useCallback(
    (
      booking: Omit<TraineeBooking, "step"> & {
        durationMinutes?: number;
        acceptDeadlineAt?: number;
      }
    ) => {
      const durationMin = booking.durationMinutes ?? 30;
      const lessonId = String(booking.lessonId);
      const coachId = String(booking.coachId);
      const traineeId = String(booking.traineeId || userId);

      const acceptDeadlineAt =
        booking.acceptDeadlineAt && booking.acceptDeadlineAt > Date.now()
          ? booking.acceptDeadlineAt
          : Date.now() + INSTANT_ACCEPT_WINDOW_MS;
      setTraineeBooking({
        ...booking,
        lessonId,
        coachId,
        traineeId,
        durationMinutes: durationMin,
        step: "waiting",
        acceptDeadlineAt,
      });

      const expiresAt = new Date(acceptDeadlineAt).toISOString();
      const payload = {
        lessonId,
        coachId,
        traineeId,
        traineeInfo: {
          _id: userId,
          fullname: (user as any)?.fullname ?? (user as any)?.fullName ?? "Enthusiast",
          profile_picture: (user as any)?.profile_picture,
        },
        expiresAt,
        duration: durationMin,
        lessonType: `Instant Lesson - ${durationMin} min`,
      };

      if (socket) {
        socket.emit(EVENTS.REQUEST, payload);
      } else {
        pendingInstantRequestRef.current = payload;
      }

      scheduleExpiry(acceptDeadlineAt, () => {
        setTraineeBooking((prev) => {
          if (!prev || String(prev.lessonId) !== lessonId) return prev;
          if (prev.step !== "waiting") return prev;
          return { ...prev, step: "expired" as const };
        });
      });
    },
    [socket, userId, user, scheduleExpiry]
  );

  const cancelBooking = useCallback(() => {
    if (!traineeBooking) return;
    const lessonId = String(traineeBooking.lessonId);
    const pending = pendingInstantRequestRef.current;
    void (async () => {
      try {
        const { cancelInstantLesson } = await import("./cancelInstantLessonApi");
        const result = await cancelInstantLesson(lessonId);
        if (pending && String((pending as any).lessonId) === lessonId) {
          pendingInstantRequestRef.current = null;
        }
        clearExpiryTimer();
        setTraineeBooking(null);
        invalidateSessionsNow(queryClient);
        void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
        if (result.refund?.refunded) {
          Alert.alert(
            "Lesson cancelled",
            "Your payment hold was released. Refunds to your wallet or card usually complete within a few minutes. Check Wallet → Activity for status.",
            [{ text: "OK" }]
          );
        } else if (result.refund?.error) {
          Alert.alert(
            "Lesson cancelled",
            "We could not confirm the refund automatically. Check Wallet → Activity or contact support if funds do not return.",
            [{ text: "OK" }]
          );
        }
      } catch {
        Alert.alert(
          "Cancel failed",
          "Could not cancel this request. Please try again or contact support.",
          [{ text: "OK" }]
        );
      }
    })();
  }, [traineeBooking, clearExpiryTimer, queryClient]);

  const clearTraineeBooking = useCallback(() => {
    setTraineeBooking(null);
  }, []);

  const minimizeBooking = useCallback(() => {
    setTraineeBooking((prev) => (prev ? { ...prev, minimized: true } : prev));
  }, []);

  const restoreBooking = useCallback(() => {
    setTraineeBooking((prev) => (prev ? { ...prev, minimized: false } : prev));
  }, []);

  const joinAcceptedLesson = useCallback(() => {
    if (!traineeBooking || traineeBooking.step !== "accepted") return;
    const lid = String(traineeBooking.lessonId);
    if (traineeAutoMeetingLessonRef.current === lid) return;
    traineeAutoMeetingLessonRef.current = lid;
    suppressRestoreWhileNavigating("trainee", lid);
    clearExpiryTimer();
    onNavigateToMeeting(lid, { skipLobby: true });
    setTraineeBooking(null);
  }, [traineeBooking, onNavigateToMeeting, clearExpiryTimer, suppressRestoreWhileNavigating]);

  const focusTrainerRequestFromSession = useCallback(
    (session: Record<string, unknown>) => {
      if (accountType !== AccountType.TRAINER) return;
      const lessonId = String(session._id ?? session.id ?? "");
      if (!lessonId || dismissedLessonIds.includes(lessonId)) return;
      if (trainerNavSuppressLessonRef.current === lessonId) return;

      const traineeInfo = sessionPartyRecord(session.trainee_info) as TrainerIncoming["traineeInfo"];
      const traineeId = String(
        session.trainee_id ?? session.traineeId ?? traineeInfo._id ?? ""
      );
      const coachId = String(
        session.trainer_id ?? session.coach_id ?? session.coachId ?? userId
      );
      const snap = session.pricing_snapshot as
        | { trainer_net_minor?: number; currency?: string | null }
        | undefined;
      const net = Number(snap?.trainer_net_minor);
      const base = {
        lessonId,
        coachId,
        traineeId,
        traineeInfo: {
          _id: String(traineeInfo._id ?? traineeId),
          fullname: traineeInfo.fullname ?? "Enthusiast",
          profile_picture: traineeInfo.profile_picture,
        },
        duration: Number(session.duration_minutes) || 30,
        lessonType: `Instant Lesson - ${Number(session.duration_minutes) || 30} min`,
        minimized: false,
        ...(Number.isFinite(net) ? { trainerNetMinor: net } : {}),
        ...(snap?.currency ? { currency: String(snap.currency) } : {}),
      };

      const status = normalizeSessionStatus(session.status as string);
      const instant = isInstantLesson(session);
      const joinRaw = session.join_deadline_at ?? session.joinDeadlineAt;
      const joinMs = joinRaw
        ? new Date(String(joinRaw)).getTime()
        : session.accepted_at
          ? new Date(String(session.accepted_at)).getTime() + INSTANT_JOIN_AFTER_ACCEPT_MS
          : Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;

      if (instant && (status === "confirmed" || status === "upcoming") && joinMs > Date.now()) {
        setTrainerIncoming({
          ...base,
          step: "accepted",
          joinDeadlineAt: joinMs,
          expiresAt: joinMs,
        });
        scheduleExpiry(joinMs, () =>
          setTrainerIncoming((prev) =>
            prev && String(prev.lessonId) === lessonId ? null : prev
          )
        );
        return;
      }

      const acceptRaw = session.accept_deadline_at ?? session.acceptDeadlineAt;
      const acceptMs = acceptRaw
        ? new Date(String(acceptRaw)).getTime()
        : Date.now() + INSTANT_ACCEPT_WINDOW_MS;
      const expiresAt = resolveIncomingExpiresAtMs(
        Number.isFinite(acceptMs) ? acceptMs : Date.now() + INSTANT_ACCEPT_WINDOW_MS
      );
      setTrainerIncoming({
        ...base,
        step: "incoming",
        expiresAt,
      });
      scheduleExpiry(expiresAt, () =>
        setTrainerIncoming((prev) =>
          prev && String(prev.lessonId) === lessonId ? null : prev
        )
      );
    },
    [accountType, userId, scheduleExpiry, dismissedLessonIds]
  );

  const restoreTraineeFlowFromSession = useCallback(
    (session: Record<string, unknown>, step: "waiting" | "accepted") => {
      const lessonId = String(session._id ?? session.id ?? "");
      if (!lessonId) return;
      if (traineeNavSuppressLessonRef.current === lessonId) return;

      const coachId = String(session.trainer_id ?? "");
      const traineeId = String(session.trainee_id ?? userId);
      const trainerInfo = (session.trainer_info ?? {}) as { fullname?: string };
      const trainerName = trainerInfo.fullname ?? "Expert";

      const acceptRaw = session.accept_deadline_at ?? session.acceptDeadlineAt;
      const acceptMs = acceptRaw
        ? new Date(String(acceptRaw)).getTime()
        : Date.now() + INSTANT_ACCEPT_WINDOW_MS;

      if (step === "waiting") {
        const durationRaw = session.duration_minutes ?? session.duration;
        const durationMinutes = Number(durationRaw);
        setTraineeBooking({
          lessonId,
          coachId,
          traineeId,
          trainerName,
          durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : undefined,
          step: "waiting",
          acceptDeadlineAt: acceptMs,
          minimized: false,
        });
        scheduleExpiry(acceptMs, () => {
          setTraineeBooking((prev) => {
            if (!prev || String(prev.lessonId) !== lessonId) return prev;
            return { ...prev, step: "expired" as const };
          });
        });
        return;
      }

      const joinRaw = session.join_deadline_at ?? session.joinDeadlineAt;
      const joinMs = joinRaw
        ? new Date(String(joinRaw)).getTime()
        : session.accepted_at
          ? new Date(String(session.accepted_at)).getTime() + INSTANT_JOIN_AFTER_ACCEPT_MS
          : Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;
      const durationRaw = session.duration_minutes ?? session.duration;
      const durationMinutes = Number(durationRaw);

      setTraineeBooking({
        lessonId,
        coachId,
        traineeId,
        trainerName,
        durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : undefined,
        step: "accepted",
        joinDeadlineAt: joinMs,
        minimized: false,
      });
      scheduleExpiry(joinMs, () => {
        setTraineeBooking((prev) => {
          if (!prev || String(prev.lessonId) !== lessonId) return prev;
          return { ...prev, step: "expired" as const, minimized: false };
        });
      });
    },
    [userId, scheduleExpiry]
  );

  const buildIncomingFromSession = useCallback(
    (session: Record<string, unknown>): InstantLessonIncomingPayload | null => {
      const lessonId = String(session._id ?? session.id ?? "");
      if (!lessonId) return null;
      const traineeInfo = sessionPartyRecord(session.trainee_info) as InstantLessonIncomingPayload["traineeInfo"];
      const traineeId = String(
        session.trainee_id ?? session.traineeId ?? traineeInfo._id ?? ""
      );
      const acceptRaw = session.accept_deadline_at ?? session.acceptDeadlineAt;
      const acceptMs = acceptRaw
        ? new Date(String(acceptRaw)).getTime()
        : Date.now() + INSTANT_ACCEPT_WINDOW_MS;
      const snap = session.pricing_snapshot as
        | { trainer_net_minor?: number; currency?: string | null }
        | undefined;
      const net = Number(snap?.trainer_net_minor);
      return {
        lessonId,
        coachId: String(session.trainer_id ?? session.coach_id ?? userId),
        traineeId,
        traineeInfo: {
          _id: String(traineeInfo._id ?? traineeId),
          fullname: traineeInfo.fullname ?? "Enthusiast",
          profile_picture: traineeInfo.profile_picture,
        },
        expiresAt: Number.isFinite(acceptMs) ? acceptMs : Date.now() + INSTANT_ACCEPT_WINDOW_MS,
        duration: Number(session.duration_minutes) || 30,
        lessonType: `Instant Lesson - ${Number(session.duration_minutes) || 30} min`,
        ...(Number.isFinite(net) ? { trainerNetMinor: net } : {}),
        ...(snap?.currency ? { currency: String(snap.currency) } : {}),
      };
    },
    [userId]
  );

  const recoverConfirmedInstantJoinMs = useCallback(async (lessonId: string) => {
    try {
      const row = await fetchMeetingSession(lessonId);
      if (!row) return null;
      const status = normalizeSessionStatus(row.status);
      if (status !== "confirmed" && status !== "upcoming") return null;
      const joinRaw = row.join_deadline_at ?? row.joinDeadlineAt;
      if (joinRaw) {
        const joinMs = new Date(String(joinRaw)).getTime();
        if (Number.isFinite(joinMs)) return joinMs;
      }
      if (row.accepted_at) {
        return (
          new Date(String(row.accepted_at)).getTime() + INSTANT_JOIN_AFTER_ACCEPT_MS
        );
      }
      return Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS;
    } catch {
      return null;
    }
  }, []);

  const acceptInstantSession = useCallback(
    async (session: Record<string, unknown>, opts?: { inline?: boolean }) => {
      if (accountType !== AccountType.TRAINER) {
        return;
      }
      const fail = (title: string, msg: string) => {
        if (opts?.inline) setAcceptError(msg);
        else Alert.alert(title, msg);
      };
      if (acceptInFlightRef.current) {
        if (!opts?.inline) {
          Alert.alert(
            "Please wait",
            "Confirmation is already in progress for this lesson."
          );
        }
        return;
      }
      let { lessonId, coachId, traineeId } = resolveInstantLessonIds(session, userId);
      coachId = userId || coachId;
      if (!traineeId) {
        const info = sessionPartyRecord(session.trainee_info);
        traineeId = String(info?._id ?? info?.id ?? session.traineeId ?? "");
      }
      if (!lessonId || !coachId || !traineeId) {
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn("[instantLesson] accept missing ids", {
            lessonId,
            coachId,
            traineeId,
            keys: Object.keys(session ?? {}),
          });
        }
        fail("Cannot accept", instantAcceptErrorMessage("missing_fields"));
        return;
      }

      const applyAcceptSuccess = (joinMs: number) => {
        void stopRinging();
        applyInstantAcceptToSessionCache(lessonId, joinMs);
        setTrainerIncoming((prev) => {
          const traineeInfo = sessionPartyRecord(session.trainee_info);
          const base =
            prev && String(prev.lessonId) === lessonId
              ? prev
              : {
                  lessonId,
                  coachId,
                  traineeId,
                  traineeInfo: {
                    _id: String(traineeInfo?._id ?? traineeId),
                    fullname: String(traineeInfo?.fullname ?? "Enthusiast"),
                    profile_picture: traineeInfo?.profile_picture as string | undefined,
                  },
                  expiresAt: joinMs,
                  duration: Number(session.duration_minutes) || 30,
                  lessonType: `Instant Lesson - ${Number(session.duration_minutes) || 30} min`,
                  minimized: false,
                };
          return {
            ...base,
            step: "accepted",
            joinDeadlineAt: joinMs,
            expiresAt: joinMs,
            minimized: false,
          };
        });
        scheduleExpiry(joinMs, () =>
          setTrainerIncoming((prev) =>
            prev && String(prev.lessonId) === lessonId ? null : prev
          )
        );
        invalidateSessionLists();
        haptics.success();
      };

      acceptInFlightRef.current = true;
      try {
        try {
          const http = await acceptInstantLessonRest({ lessonId, traineeId });
          const joinMs = new Date(http.joinDeadlineAt).getTime();
          applyAcceptSuccess(joinMs);
          return;
        } catch (httpErr: unknown) {
          const httpCode = isAxiosError(httpErr)
            ? String((httpErr.response?.data as { error?: string })?.error ?? "")
            : "";
          const recovered = await recoverConfirmedInstantJoinMs(lessonId);
          if (recovered) {
            applyAcceptSuccess(recovered);
            return;
          }
          if (!socket?.connected) {
            const msg = isAxiosError(httpErr)
              ? instantAcceptErrorMessage(
                  httpCode,
                  (httpErr.response?.data as { message?: string })?.message ??
                    getApiErrorMessage(httpErr)
                )
              : instantAcceptErrorMessage(httpCode);
            fail("Could not accept", msg);
            throw httpErr;
          }
          if (__DEV__) {
            // eslint-disable-next-line no-console
            console.warn("[instantLesson] REST accept failed, trying socket", httpErr);
          }
        }

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error("accept_timeout"));
          }, 15_000);
          emitAccept(
            lessonId,
            coachId,
            traineeId,
            (joinMs) => {
              clearTimeout(timer);
              applyAcceptSuccess(joinMs);
              resolve();
            },
            (error, detail) => {
              clearTimeout(timer);
              const err = new Error(error);
              (err as Error & { detail?: string }).detail = detail;
              reject(err);
            }
          );
        });
      } catch (e: unknown) {
        const recovered = await recoverConfirmedInstantJoinMs(lessonId);
        if (recovered) {
          applyAcceptSuccess(recovered);
          return;
        }
        const code = e instanceof Error ? e.message : "accept_failed";
        const detail =
          e instanceof Error ? (e as Error & { detail?: string }).detail : undefined;
        const msg = instantAcceptErrorMessage(code, detail);
        fail("Accept failed", msg);
        throw e;
      } finally {
        acceptInFlightRef.current = false;
      }
    },
    [
      socket,
      userId,
      accountType,
      emitAccept,
      scheduleExpiry,
      invalidateSessionLists,
      applyInstantAcceptToSessionCache,
      stopRinging,
      setTrainerIncoming,
      recoverConfirmedInstantJoinMs,
    ]
  );

  const declineInstantSession = useCallback(
    async (session: Record<string, unknown>) => {
      if (accountType !== AccountType.TRAINER) return;
      let { lessonId, coachId, traineeId } = resolveInstantLessonIds(session, userId);
      if (!traineeId) {
        const info = session.trainee_info as Record<string, unknown> | undefined;
        traineeId = String(info?._id ?? session.traineeId ?? "");
      }
      if (!coachId) {
        coachId = String(session.trainer_id ?? session.coach_id ?? userId);
      }
      if (!lessonId || !coachId || !traineeId) {
        Alert.alert(
          "Cannot decline",
          "This session is missing booking details. Close and reopen the session, then try again."
        );
        // Soft-return: Alert already shown; callers must not see an uncaught rejection.
        return;
      }
      session = {
        ...session,
        _id: lessonId,
        trainer_id: coachId,
        trainee_id: traineeId,
      };
      void stopRinging();
      markLessonDismissed(lessonId);
      // Drop from Upcoming immediately — same pattern as scheduled SessionActionModal decline.
      void cancelSessionListQueries(queryClient);
      removeSessionFromQueryCaches(queryClient, lessonId);
      try {
        await declineInstantLessonRest({ lessonId, traineeId });
      } catch {
        if (socket?.connected) {
          socket.emit(EVENTS.DECLINE, { lessonId, coachId, traineeId });
        }
      }
      clearExpiryTimer();
      void dismissInstantLessonIncomingCall(lessonId);
      void endInstantLessonCall(lessonId);
      setTrainerIncoming(null);
      invalidateSessionLists();
    },
    [
      socket,
      userId,
      accountType,
      queryClient,
      stopRinging,
      clearExpiryTimer,
      markLessonDismissed,
      invalidateSessionLists,
    ]
  );

  const acceptRequest = useCallback(async () => {
    if (accountType !== AccountType.TRAINER) return;
    if (!trainerIncoming || trainerIncoming.step !== "incoming") return;
    const traineeId =
      trainerIncoming.traineeId || String(trainerIncoming.traineeInfo?._id ?? "");
    setAcceptError(null);
    await acceptInstantSession(
      {
        _id: trainerIncoming.lessonId,
        id: trainerIncoming.lessonId,
        trainer_id: userId || trainerIncoming.coachId,
        trainee_id: traineeId,
        trainee_info: trainerIncoming.traineeInfo,
        is_instant: true,
      },
      { inline: true }
    ).catch(() => {
      /* error surfaced inline via acceptError */
    });
  }, [accountType, trainerIncoming, acceptInstantSession, userId]);

  const declineRequest = useCallback(() => {
    if (accountType !== AccountType.TRAINER) return;
    if (!trainerIncoming || trainerIncoming.step !== "incoming") return;
    const traineeId =
      trainerIncoming.traineeId || String(trainerIncoming.traineeInfo?._id ?? "");
    void declineInstantSession({
      _id: trainerIncoming.lessonId,
      id: trainerIncoming.lessonId,
      trainer_id: trainerIncoming.coachId,
      trainee_id: traineeId,
      trainee_info: trainerIncoming.traineeInfo,
    }).catch(() => {});
  }, [accountType, trainerIncoming, declineInstantSession]);

  const acceptIncomingPayload = useCallback(
    async (payload: InstantLessonIncomingPayload) => {
      await acceptInstantSession({
        _id: payload.lessonId,
        trainer_id: payload.coachId,
        trainee_id: payload.traineeId,
        trainee_info: payload.traineeInfo,
        duration_minutes: payload.duration,
      });
    },
    [acceptInstantSession]
  );

  const declineIncomingPayload = useCallback(
    async (payload: InstantLessonIncomingPayload) => {
      setTrainerIncoming({
        lessonId: payload.lessonId,
        coachId: payload.coachId,
        traineeId: payload.traineeId,
        traineeInfo: payload.traineeInfo,
        expiresAt: payload.expiresAt,
        step: "incoming",
        minimized: false,
        duration: payload.duration,
        lessonType: payload.lessonType,
        trainerNetMinor: payload.trainerNetMinor,
        currency: payload.currency,
      });
      await declineInstantSession({
        _id: payload.lessonId,
        trainer_id: payload.coachId,
        trainee_id: payload.traineeId,
      });
    },
    [declineInstantSession]
  );

  useEffect(() => {
    registerInstantLessonActionHandlers({
      acceptIncoming: acceptIncomingPayload,
      declineIncoming: async (lessonId) => {
        const built = buildIncomingFromSession({ _id: lessonId });
        if (built) await declineIncomingPayload(built);
      },
    });
    return () => registerInstantLessonActionHandlers({});
  }, [acceptIncomingPayload, declineIncomingPayload, buildIncomingFromSession]);

  useEffect(() => {
    return () => {
      if (traineeNavSuppressTimerRef.current) clearTimeout(traineeNavSuppressTimerRef.current);
      if (trainerNavSuppressTimerRef.current) clearTimeout(trainerNavSuppressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const pending = await consumeInstantLessonNotificationAction();
        if (!pending) return;
        const isTrainer =
          accountType === AccountType.TRAINER || accountType === "trainer";
        // Accept/decline from CallKeep/push is expert-only; Enthu must ignore leftovers.
        if (pending.action === "INSTANT_LESSON_ACCEPT") {
          if (!isTrainer) return;
          await acceptIncomingPayload(pending.payload);
        } else if (pending.action === "INSTANT_LESSON_DECLINE") {
          if (!isTrainer) return;
          await declineIncomingPayload(pending.payload);
        }
      } catch (err) {
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn("[instantLesson] pending notification action failed", err);
        }
      }
    })();
  }, [acceptIncomingPayload, declineIncomingPayload, accountType]);

  const value = useMemo(
    () => ({
      trainerIncoming,
      traineeBooking,
      acceptRequest,
      declineRequest,
      expireRequest,
      startBooking,
      cancelBooking,
      clearTraineeBooking,
      minimizeBooking,
      restoreBooking,
      joinAcceptedLesson,
      joinTrainerLesson,
      minimizeTrainerAccepted,
      restoreTrainerAccepted,
      restoreTrainerIncoming,
      minimizeTrainerIncoming,
      clearTrainerIncoming,
      focusTrainerRequestFromSession,
      restoreTraineeFlowFromSession,
      acceptInstantSession,
      declineInstantSession,
      acceptError,
    }),
    [
      acceptError,
      trainerIncoming,
      traineeBooking,
      acceptRequest,
      declineRequest,
      expireRequest,
      startBooking,
      cancelBooking,
      clearTraineeBooking,
      minimizeBooking,
      restoreBooking,
      joinAcceptedLesson,
      joinTrainerLesson,
      minimizeTrainerAccepted,
      restoreTrainerAccepted,
      restoreTrainerIncoming,
      minimizeTrainerIncoming,
      clearTrainerIncoming,
      focusTrainerRequestFromSession,
      restoreTraineeFlowFromSession,
      acceptInstantSession,
      declineInstantSession,
    ]
  );

  return <InstantLessonContext.Provider value={value}>{children}</InstantLessonContext.Provider>;
}

export function useInstantLesson(): InstantLessonContextValue {
  return useContext(InstantLessonContext);
}
