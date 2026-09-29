/**
 * Keeps mobile session UI aligned with web + Mongo when the app reconnects.
 * Runs on socket connect and when returning to foreground — does not auto-join
 * meetings (user taps Join / Rejoin or push deep link).
 */

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useAuth } from "../auth/context/AuthContext";
import { useInstantLesson } from "../instant-lesson/InstantLessonContext";
import { fetchScheduledMeetings } from "../home/api/homeApi";
import { useSocket } from "../socket/SocketContext";
import { invalidateForSocketEvent, invalidateSessions } from "../../lib/queryInvalidation";
import { LESSON_SOCKET_EVENTS } from "../../lib/sessions/sessionContract";
import { queryKeys } from "../../lib/queryKeys";
import {
  onRecordingUploaded,
  resumeAllRecordingUploads,
} from "../calling/recordingUploadManager";
import {
  accountTypeToReconcileRole,
  reconcileInstantLessonRows,
} from "../../lib/sessions/reconcileCrossPlatformSessions";

const RECONCILE_DEBOUNCE_MS = 800;
const SESSIONS_FETCH_COOLDOWN_MS = 30_000;
/** Trainee waiting fallback when the ACCEPT socket event is missed (background / reconnect). */
const WAITING_POLL_MS = 5_000;

export function SessionLifecycleBridge() {
  const { status, accountType, user } = useAuth();
  const { socket, isConnected } = useSocket();
  const queryClient = useQueryClient();
  const {
    trainerIncoming,
    traineeBooking,
    focusTrainerRequestFromSession,
    restoreTraineeFlowFromSession,
  } = useInstantLesson();

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRunRef = useRef(0);
  const lastSessionsFetchRef = useRef(0);
  const trainerIncomingRef = useRef(trainerIncoming);
  const traineeBookingRef = useRef(traineeBooking);
  const focusTrainerRef = useRef(focusTrainerRequestFromSession);
  const restoreTraineeRef = useRef(restoreTraineeFlowFromSession);
  const runRef = useRef<((force?: boolean) => void) | null>(null);

  trainerIncomingRef.current = trainerIncoming;
  traineeBookingRef.current = traineeBooking;
  focusTrainerRef.current = focusTrainerRequestFromSession;
  restoreTraineeRef.current = restoreTraineeFlowFromSession;

  useEffect(() => {
    if (status !== "signedIn" || !socket) return;

    const onLessonEnded = (payload?: { sessionId?: string }) => {
      invalidateForSocketEvent(queryClient, LESSON_SOCKET_EVENTS.TIME_ENDED);
      if (payload?.sessionId) {
        invalidateSessions(queryClient);
      }
    };

    socket.on(LESSON_SOCKET_EVENTS.TIME_ENDED, onLessonEnded);
    return () => {
      socket.off(LESSON_SOCKET_EVENTS.TIME_ENDED, onLessonEnded);
    };
  }, [status, socket, queryClient]);

  useEffect(() => {
    if (status !== "signedIn") return;

    const userId = String((user as { _id?: string; id?: string })?._id ?? (user as { id?: string })?.id ?? "");
    const role = accountTypeToReconcileRole(accountType);
    if (!userId || !role) return;

    const run = (force = false) => {
      const now = Date.now();
      if (now - lastRunRef.current < RECONCILE_DEBOUNCE_MS) return;
      lastRunRef.current = now;

      void (async () => {
        const skipFetch =
          !force && now - lastSessionsFetchRef.current < SESSIONS_FETCH_COOLDOWN_MS;
        const staleTime = force ? 0 : SESSIONS_FETCH_COOLDOWN_MS;

        let rows: Record<string, unknown>[] = [];
        if (skipFetch) {
          const cachedUpcoming = queryClient.getQueryData<any[]>(queryKeys.sessions.upcoming);
          const cachedConfirmed = queryClient.getQueryData<any[]>(
            queryKeys.sessions.list("confirmed")
          );
          if (Array.isArray(cachedUpcoming) || Array.isArray(cachedConfirmed)) {
            const seen = new Set<string>();
            for (const r of [...(cachedUpcoming ?? []), ...(cachedConfirmed ?? [])]) {
              const id = String(r._id ?? r.id ?? "");
              if (!id || seen.has(id)) continue;
              seen.add(id);
              rows.push(r as Record<string, unknown>);
            }
          }
        }

        if (rows.length === 0) {
          try {
            const [upcoming, confirmed] = await Promise.all([
              queryClient.fetchQuery({
                queryKey: queryKeys.sessions.upcoming,
                queryFn: () => fetchScheduledMeetings("upcoming"),
                staleTime,
              }),
              queryClient.fetchQuery({
                queryKey: queryKeys.sessions.list("confirmed"),
                queryFn: () => fetchScheduledMeetings("confirmed"),
                staleTime,
              }),
            ]);
            lastSessionsFetchRef.current = Date.now();
            const seen = new Set<string>();
            for (const r of [...upcoming, ...confirmed]) {
              const id = String(r._id ?? r.id ?? "");
              if (!id || seen.has(id)) continue;
              seen.add(id);
              rows.push(r as Record<string, unknown>);
            }
          } catch {
            return;
          }
        }

        const picked = reconcileInstantLessonRows(rows, role, userId);

        if (role === "trainer") {
          if (!trainerIncomingRef.current && picked.trainerIncomingSession) {
            focusTrainerRef.current(picked.trainerIncomingSession);
          } else if (!trainerIncomingRef.current && picked.trainerAcceptedSession) {
            focusTrainerRef.current(picked.trainerAcceptedSession);
          }
        } else {
          const booking = traineeBookingRef.current;
          const accepted = picked.traineeAcceptedSession;
          const acceptedId = accepted ? String(accepted._id ?? accepted.id ?? "") : "";
          if (!booking && picked.traineeWaitingSession) {
            restoreTraineeRef.current(picked.traineeWaitingSession, "waiting");
          } else if (accepted && !booking) {
            restoreTraineeRef.current(accepted, "accepted");
          } else if (
            accepted &&
            booking?.step === "waiting" &&
            String(booking.lessonId) === acceptedId
          ) {
            restoreTraineeRef.current(accepted, "accepted");
          }
        }
      })();
    };
    runRef.current = run;
    // Waiting poll still uses run() over REST while the socket is down.
    if (!isConnected) {
      return () => {
        runRef.current = null;
      };
    }

    // Trainers bypass the sessions cache: a request that arrived while the socket was
    // down or the app was backgrounded is never in the cached rows.
    const schedule = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => run(role === "trainer"), RECONCILE_DEBOUNCE_MS);
    };

    schedule();

    const onAppState = (next: AppStateStatus) => {
      if (next === "active") schedule();
    };
    const sub = AppState.addEventListener("change", onAppState);

    return () => {
      sub.remove();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      runRef.current = null;
    };
  }, [status, isConnected, accountType, user, queryClient]);

  // Finish lesson recordings whose upload was cut off by backgrounding / relaunch.
  useEffect(() => {
    if (status !== "signedIn") return;
    const resume = () => {
      void resumeAllRecordingUploads().catch(() => undefined);
    };
    resume();
    const offUploaded = onRecordingUploaded(() => invalidateSessions(queryClient));
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") resume();
    });
    return () => {
      sub.remove();
      offUploaded();
    };
  }, [status, queryClient]);

  const waitingLessonId =
    traineeBooking?.step === "waiting" ? String(traineeBooking.lessonId) : null;
  useEffect(() => {
    if (!waitingLessonId) return;
    const id = setInterval(() => {
      if (AppState.currentState === "active") runRef.current?.(true);
    }, WAITING_POLL_MS);
    return () => clearInterval(id);
  }, [waitingLessonId]);

  return null;
}
