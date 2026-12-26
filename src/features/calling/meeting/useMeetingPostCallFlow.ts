import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import type { Socket } from "socket.io-client";

import {
  NOTIFICATION_TYPES,
} from "../../notifications/NotificationContext";
import {
  endSessionEarly,
  fetchSessionDepartureStatus,
  initiateSessionDeparture,
  isSessionEndedFromDeparture,
} from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { reportLiveLessonJourneyEvent, reportOpsEvent } from "../../ops/opsEventsApi";
import {
  GAME_PLAN_SOCKET_EVENTS,
  LESSON_SOCKET_EVENTS,
  SESSION_DEPARTURE_SOCKET_EVENTS,
} from "../../../lib/sessions/sessionContract";
import { patchSessionInQueryCaches } from "../../../lib/queryInvalidation";
import { lessonEndBlock } from "../../../lib/sessions/sessionUtils";
import { CALL_EVENTS } from "../callEvents";
import {
  departureNotStartedHint,
  departureStayLabel,
  leaveLessonConfirmTitle,
  leaveUnendedBody,
  partnerChoseStayToastBody,
  partnerStayedLeaveLabel,
  stayedActiveToastBody,
} from "../lessonExitCopy";
import { lessonEndRefusalMessage } from "../lessonEndRefusal";
import {
  canInitiatorSkipWaiting,
  INITIATOR_SKIP_WAIT_MS,
  runAfterLeaveReasonModalClose,
  withLeaveApiTimeout,
} from "../liveLessonPostCallLogic";
import { confirmViewerRated } from "../postSessionRatingStore";
import {
  fetchSessionHandoffSummary,
  fetchSessionJoinReadiness,
  type SessionHandoffSummary,
} from "../sessionLiveApi";
import { useSessionDeparture } from "../useSessionDeparture";
import type { EarlyEndReasonPayload } from "../earlyEndReasons";
import type { LessonEndedBy } from "../useLessonTimer";
import { useInstantLesson } from "../../instant-lesson/InstantLessonContext";
import { stopCallHeartbeat } from "../callRejoinStore";

export function useMeetingPostCallFlow({
  socket,
  lessonId,
  myId,
  isTrainer,
  peerEndedCall,
  lessonTimerStatus,
  endCall,
  leaveCall,
  onPostCallFlowStart,
  onDepartureInitiated,
  pushLocalToast,
  refreshSessionsAfterLessonEnd,
  extensionReset,
  onPartnerAcceptedEndExtra,
  session,
  partnerInSession,
  onExit,
  onDepartureRefused,
}: {
  socket: Socket | null;
  lessonId: string;
  myId: string;
  isTrainer: boolean;
  peerEndedCall: boolean;
  lessonTimerStatus: string;
  endCall: () => void;
  /** Drop local media without the hang-up signal. */
  leaveCall: () => void;
  onPostCallFlowStart: () => void;
  onDepartureInitiated?: () => void;
  pushLocalToast: (toast: any) => void;
  refreshSessionsAfterLessonEnd: () => void;
  extensionReset: () => void;
  onPartnerAcceptedEndExtra?: () => void;
  session: Record<string, unknown> | null;
  partnerInSession: boolean;
  /** Leave the meeting screen. */
  onExit: () => void;
  /** The API refused the end: the lesson carries on. */
  onDepartureRefused?: () => void;
}) {
  const queryClient = useQueryClient();
  const { clearTraineeBooking, clearTrainerIncoming } = useInstantLesson();
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [handoffSummary, setHandoffSummary] = useState<SessionHandoffSummary | null>(null);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [wrapUpOpen, setWrapUpOpen] = useState(false);
  const [ratingDoneThisSession, setRatingDoneThisSession] = useState(false);
  const gamePlanOpenedFromWrapUpRef = useRef(false);
  const postCallFlowStartedRef = useRef(false);
  const [postCallFlowStarted, setPostCallFlowStarted] = useState(false);
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const [awaitingPartnerEnd, setAwaitingPartnerEnd] = useState(false);
  const [awaitingPartnerTimedOut, setAwaitingPartnerTimedOut] = useState(false);
  const [partnerStayedAfterDeparture, setPartnerStayedAfterDeparture] = useState(false);
  const [rejoinBlockedDismissed, setRejoinBlockedDismissed] = useState(false);
  const [endedNotice, setEndedNotice] = useState<LessonEndedBy | null>(null);
  const [leaveReasonOpen, setLeaveReasonOpen] = useState(false);
  const [endPartnerReasonOpen, setEndPartnerReasonOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const lastLeaveReasonRef = useRef<EarlyEndReasonPayload | null>(null);
  const extensionResetRef = useRef(extensionReset);
  extensionResetRef.current = extensionReset;

  useEffect(() => {
    if (!lessonId) return;
    reportLiveLessonJourneyEvent({
      event_type: "LESSON_STARTED",
      session_id: lessonId,
      title: "Live lesson opened",
      correlation_id: `mobile:lesson-started:${lessonId}`,
    });
  }, [lessonId]);

  const openHandoff = useCallback(async () => {
    setHandoffLoading(true);
    setHandoffOpen(true);
    try {
      const summary = await fetchSessionHandoffSummary(lessonId);
      setHandoffSummary(summary);
    } catch {
      setHandoffSummary(null);
    } finally {
      setHandoffLoading(false);
    }
  }, [lessonId]);

  // The stitched PDF usually lands after the handoff sheet opens; refresh the
  // summary silently so the "Open game plan" link appears without a reopen.
  useEffect(() => {
    if (!handoffOpen || !socket || !lessonId) return;
    const refresh = (payload?: { sessionId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(lessonId)) return;
      void fetchSessionHandoffSummary(lessonId)
        .then((summary) => setHandoffSummary(summary))
        .catch(() => {
          /* keep the last good summary */
        });
    };
    socket.on(GAME_PLAN_SOCKET_EVENTS.SHARED, refresh);
    socket.on(GAME_PLAN_SOCKET_EVENTS.PDF_READY, refresh);
    return () => {
      socket.off(GAME_PLAN_SOCKET_EVENTS.SHARED, refresh);
      socket.off(GAME_PLAN_SOCKET_EVENTS.PDF_READY, refresh);
    };
  }, [handoffOpen, socket, lessonId]);

  const continueAfterWrapUp = useCallback(async () => {
    setWrapUpOpen(false);
    const already = (await confirmViewerRated(lessonId, isTrainer)) === true;
    if (already) {
      setRatingDoneThisSession(true);
      void openHandoff();
      return;
    }
    setRatingsOpen(true);
  }, [lessonId, isTrainer, openHandoff]);

  const startPostCallSteps = useCallback(async () => {
    if (!isTrainer) {
      const already = (await confirmViewerRated(lessonId, isTrainer)) === true;
      if (already) setRatingDoneThisSession(true);
      if (!already) setRatingsOpen(true);
      else void openHandoff();
      return;
    }
    // Trainer: PDF game plan first (Discard / Save Draft / Publish), then rating.
    // MeetingSessionModals opens the game plan when wrapUpOpen flips true.
    setWrapUpOpen(true);
  }, [isTrainer, lessonId, openHandoff]);

  /** `endedByPeer` → tell them who ended the lesson and why before rating. */
  const openPostCallFlow = useCallback(
    async (endedByPeer?: LessonEndedBy | null) => {
      if (postCallFlowStartedRef.current) return;
      setAwaitingPartnerEnd(false);
      postCallFlowStartedRef.current = true;
      setPostCallFlowStarted(true);
      reportLiveLessonJourneyEvent({
        event_type: "LESSON_ENDED",
        session_id: lessonId,
        title: endedByPeer ? "Partner ended the lesson" : "Lesson ended",
        correlation_id: `mobile:lesson-ended:${lessonId}`,
      });
      clearTraineeBooking();
      clearTrainerIncoming();
      refreshSessionsAfterLessonEnd();
      onPostCallFlowStart();
      if (endedByPeer) {
        setEndedNotice(endedByPeer);
        return;
      }
      await startPostCallSteps();
    },
    [
      clearTraineeBooking,
      clearTrainerIncoming,
      onPostCallFlowStart,
      refreshSessionsAfterLessonEnd,
      startPostCallSteps,
    ]
  );

  const dismissEndedNotice = useCallback(() => {
    setEndedNotice(null);
    void startPostCallSteps();
  }, [startPostCallSteps]);

  const finishSessionWithReason = useCallback(
    async (reason: EarlyEndReasonPayload) => {
      const res = await endSessionEarly(lessonId, reason);
      patchSessionInQueryCaches(queryClient, lessonId, {
        ...(res?.session ?? {}),
        status: res?.session?.status ?? "completed",
        actual_end_at:
          res?.session?.actual_end_at ?? new Date().toISOString(),
      });
      clearTraineeBooking();
      clearTrainerIncoming();
      refreshSessionsAfterLessonEnd();
    },
    [
      clearTraineeBooking,
      clearTrainerIncoming,
      lessonId,
      queryClient,
      refreshSessionsAfterLessonEnd,
    ]
  );

  const departure = useSessionDeparture({
    socket,
    sessionId: lessonId,
    myUserId: myId,
    isTrainer,
    onPartnerAcceptedEnd: () => {
      onPartnerAcceptedEndExtra?.();
      extensionResetRef.current?.();
      void openPostCallFlow();
    },
    onStayedActive: () => {
      reportOpsEvent({
        event_type: "SESSION_DEPARTURE_STAYED",
        category: "call",
        session_id: lessonId,
        title: "Partner stayed after departure",
      });
      pushLocalToast({
        title: "Lesson still active",
        description: stayedActiveToastBody(isTrainer),
        type: NOTIFICATION_TYPES.TRANSCATIONAL,
      });
    },
    onRespondError: (msg) => {
      pushLocalToast({
        title: "Couldn't update session",
        description: msg,
        type: NOTIFICATION_TYPES.TRANSCATIONAL,
      });
    },
  });

  useEffect(() => {
    if (!socket || !lessonId) return;
    const onStayed = (payload: { sessionId?: string; respondedByUserId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(lessonId)) return;
      // This banner and toast are for the one who left, not the one who chose to stay.
      if (String(payload?.respondedByUserId) === String(myId)) return;
      setAwaitingPartnerEnd(false);
      setPartnerStayedAfterDeparture(true);
      void departure.refreshStatus();
      pushLocalToast({
        title: "Lesson still active",
        description: partnerChoseStayToastBody(isTrainer),
        type: NOTIFICATION_TYPES.TRANSCATIONAL,
      });
    };
    const onResolved = (payload: { sessionId?: string; acceptEnd?: boolean }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(lessonId)) return;
      if (!payload?.acceptEnd) return;
      setAwaitingPartnerEnd(false);
      setPartnerStayedAfterDeparture(false);
      if (!postCallFlowStartedRef.current) {
        void openPostCallFlow();
      }
    };
    socket.on(SESSION_DEPARTURE_SOCKET_EVENTS.STAYED, onStayed);
    socket.on(SESSION_DEPARTURE_SOCKET_EVENTS.RESOLVED, onResolved);
    return () => {
      socket.off(SESSION_DEPARTURE_SOCKET_EVENTS.STAYED, onStayed);
      socket.off(SESSION_DEPARTURE_SOCKET_EVENTS.RESOLVED, onResolved);
    };
  }, [
    socket,
    lessonId,
    myId,
    isTrainer,
    departure.refreshStatus,
    openPostCallFlow,
    pushLocalToast,
  ]);

  useEffect(() => {
    if (!peerEndedCall) return;
    void departure.recoverPendingPrompt();
  }, [peerEndedCall, departure.recoverPendingPrompt]);

  // The reason form belongs to the prompt: it closes with it.
  useEffect(() => {
    if (!departure.prompt) setEndPartnerReasonOpen(false);
  }, [departure.prompt]);

  useEffect(() => {
    if (!awaitingPartnerEnd) return;
    departure.clearPrompt();
    setEndPartnerReasonOpen(false);
  }, [awaitingPartnerEnd, departure.clearPrompt]);

  useEffect(() => {
    if (lessonTimerStatus !== "ended") return;
    stopCallHeartbeat();
  }, [lessonTimerStatus]);

  useEffect(() => {
    if (!awaitingPartnerEnd || postCallFlowStartedRef.current) return;
    if (lessonTimerStatus === "ended") {
      void openPostCallFlow();
    }
  }, [awaitingPartnerEnd, lessonTimerStatus, openPostCallFlow]);

  useEffect(() => {
    if (!awaitingPartnerEnd || postCallFlowStartedRef.current) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const readiness = await fetchSessionJoinReadiness(lessonId);
        if (cancelled || postCallFlowStartedRef.current) return;
        if (readiness?.timer?.status === "ended") {
          void openPostCallFlow();
          return;
        }
        const res = await fetchSessionDepartureStatus(lessonId);
        if (cancelled || postCallFlowStartedRef.current) return;
        if (isSessionEndedFromDeparture(res)) {
          void openPostCallFlow();
        }
      } catch {
        /* poll errors are non-fatal */
      }
    };
    void tick();
    const id = setInterval(tick, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [awaitingPartnerEnd, lessonId, openPostCallFlow]);

  useEffect(() => {
    if (!awaitingPartnerEnd || postCallFlowStarted) {
      setAwaitingPartnerTimedOut(false);
      return;
    }
    // Confirm & End soft path: Continue available immediately when wait ms is 0.
    if (INITIATOR_SKIP_WAIT_MS <= 0) {
      setAwaitingPartnerTimedOut(true);
      return;
    }
    const id = setTimeout(
      () => setAwaitingPartnerTimedOut(true),
      INITIATOR_SKIP_WAIT_MS
    );
    return () => clearTimeout(id);
  }, [awaitingPartnerEnd, postCallFlowStarted]);

  const initiatorCanSkipWaiting = canInitiatorSkipWaiting({
    awaitingPartnerTimedOut,
    partnerStayedAfterDeparture,
  });

  // A partner who joined and then dropped has still joined.
  const partnerSeenRef = useRef(false);
  useEffect(() => {
    if (partnerInSession) partnerSeenRef.current = true;
  }, [partnerInSession]);
  // The API refuses to end a scheduled lesson before `start_time`, by its own clock.
  const serverOffsetRef = useRef<number | null>(null);
  useEffect(() => {
    if (!socket) return;
    const onSync = (payload?: { serverNow?: number }) => {
      if (typeof payload?.serverNow === "number") {
        serverOffsetRef.current = payload.serverNow - Date.now();
      }
    };
    socket.on(LESSON_SOCKET_EVENTS.STATE_SYNC, onSync);
    return () => {
      socket.off(LESSON_SOCKET_EVENTS.STATE_SYNC, onSync);
    };
  }, [socket]);
  // The clock also runs when both join early, so it cannot show that the lesson has started.
  // Without server time it only excuses a device that is up to 60 s behind.
  const timerUnderWay = lessonTimerStatus === "running" || lessonTimerStatus === "paused";
  const endCheckTime = useCallback(
    () => new Date(Date.now() + (serverOffsetRef.current ?? (timerUnderWay ? 60_000 : 0))),
    [timerUnderWay]
  );

  /**
   * Leave without ending. Not `endCall`: a hang-up asks the partner to stay or
   * end, while this only tells the API to expect a rejoin.
   */
  const leaveWithoutEnding = useCallback(() => {
    socket?.emit(CALL_EVENTS.ON_CALL_LEAVE, { sessionId: lessonId, userId: myId });
    onExit();
  }, [socket, lessonId, myId, onExit]);

  /**
   * The connection-lost screen. Neither button ends the lesson, so no `endCall`:
   * its `close` shuts the partner's call and records a departure.
   */
  const rejoinLostConnection = useCallback(
    (rejoin: () => void) => {
      leaveCall();
      rejoin();
    },
    [leaveCall]
  );
  const leaveLostConnection = useCallback(
    (exit: () => void) => {
      // Said here because the LiveKit engine does not send it on its own.
      socket?.emit(CALL_EVENTS.ON_CALL_LEAVE, { sessionId: lessonId, userId: myId });
      leaveCall();
      exit();
    },
    [socket, lessonId, myId, leaveCall]
  );

  /** `canStay` is false once the call is already torn down. */
  const offerLeave = useCallback(
    (message: string, canStay = true) => {
      const leave = { text: partnerStayedLeaveLabel(), onPress: leaveWithoutEnding };
      Alert.alert(
        leaveLessonConfirmTitle(),
        message,
        canStay ? [{ text: departureStayLabel(), style: "cancel" }, leave] : [leave],
        { cancelable: canStay }
      );
    },
    [leaveWithoutEnding]
  );

  const confirmExit = useCallback(() => {
    const joined = partnerInSession || partnerSeenRef.current || !!session?.both_joined_at;
    const block = lessonEndBlock(session, joined, endCheckTime());
    if (block) offerLeave(leaveUnendedBody(block, isTrainer));
    else setLeaveReasonOpen(true);
  }, [session, partnerInSession, endCheckTime, isTrainer, offerLeave]);

  /**
   * Close leave-reason Modal first, then endCall + post-call after interactions
   * so RatingsModal does not race Android Modal teardown.
   */
  const endCallThenOpenPostCall = useCallback(() => {
    endCall();
    let cancelDefer: (() => void) | null = null;
    // InteractionManager was removed in RN 0.88: wait two frames instead.
    let cancelled = false;
    let inner: number | undefined;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        if (cancelled) return;
        cancelDefer = runAfterLeaveReasonModalClose(() => {
          void openPostCallFlow();
        });
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(outer);
      if (inner !== undefined) cancelAnimationFrame(inner);
      cancelDefer?.();
    };
  }, [endCall, openPostCallFlow]);

  /** After leave-and-wait fallback: force full end so "Session in progress" clears. */
  const skipWaitingAndEnd = useCallback(() => {
    void (async () => {
      const reason = lastLeaveReasonRef.current ?? {
        reasonCode: "session_completed_early",
      };
      try {
        await finishSessionWithReason(reason);
      } catch (err) {
        const refusal = lessonEndRefusalMessage(err);
        if (refusal) {
          offerLeave(refusal, false);
          return;
        }
        /* still open post-call — session may already be ended */
      }
      void openPostCallFlow();
    })();
  }, [finishSessionWithReason, offerLeave, openPostCallFlow]);

  const submitLeaveReason = useCallback(
    (reason: EarlyEndReasonPayload) => {
      void (async () => {
        setLeaveBusy(true);
        lastLeaveReasonRef.current = reason;
        onDepartureInitiated?.();
        setPartnerStayedAfterDeparture(false);
        setAwaitingPartnerTimedOut(false);
        // Close reason sheet immediately so Android Modal teardown cannot block
        // touch / stack under a remounting network banner during the API wait.
        setLeaveReasonOpen(false);
        setEndPartnerReasonOpen(false);
        departure.clearPrompt();
        try {
          // "Confirm & End Session" fully ends the booking (not just leave-and-wait).
          // Partner still in-call gets LESSON_TIMER.ENDED via endLessonEarly.
          await withLeaveApiTimeout(finishSessionWithReason(reason));
          // Not a failure — and it used to omit the reason it announced, so the
          // pack showed an unexplained "error". The server also records the end
          // (SESSION_ENDED); this adds the client-side view of who and why.
          reportOpsEvent({
            event_type: "SESSION_DEPARTURE_INITIATED",
            category: "call",
            severity: "info",
            session_id: lessonId,
            title: `${isTrainer ? "Coach" : "Trainee"} ended session`,
            summary: `reason=${reason.reasonCode}`,
            payload: {
              role: isTrainer ? "trainer" : "trainee",
              reasonCode: reason.reasonCode,
              reasonText: reason.reasonText ?? null,
              leaveKind: "hard_end",
            },
          });
          setAwaitingPartnerEnd(false);
          endCallThenOpenPostCall();
        } catch (err: unknown) {
          setAwaitingPartnerEnd(false);
          const msg = getApiErrorMessage(
            err,
            "Could not leave the lesson. Check your connection and try again."
          );
          console.warn(
            `[leave-session] endSessionEarly failed for ${isTrainer ? "trainer" : "trainee"}:`,
            msg,
            err
          );
          const terminal =
            /cancelled|already ended|session has ended|session not found/i.test(msg);
          if (terminal) {
            clearTraineeBooking();
            clearTrainerIncoming();
            endCallThenOpenPostCall();
            return;
          }
          const refusal = lessonEndRefusalMessage(err);
          if (refusal) {
            // Nothing to end: a departure would only ask the partner to end it.
            onDepartureRefused?.();
            offerLeave(refusal);
            return;
          }
          // Fallback: asymmetric departure if hard-end is rejected mid-lesson
          // (e.g. trainee lacks permission to fully end the booking).
          try {
            const depRes = await withLeaveApiTimeout(
              initiateSessionDeparture(lessonId, reason)
            );
            if (isSessionEndedFromDeparture(depRes)) {
              endCallThenOpenPostCall();
              return;
            }
            // Soft departure accepted — if the lesson timer already ended (both
            // peers hard-ended near-simultaneously), skip the wait overlay.
            if (lessonTimerStatus === "ended") {
              endCallThenOpenPostCall();
              return;
            }
            // Soft departure: leave the room; wait overlay shows with Continue
            // available immediately (see INITIATOR_SKIP_WAIT_MS). Not `endCall`:
            // its hang-up shuts the partner's call, so video never comes back.
            setAwaitingPartnerEnd(true);
            leaveCall();
          } catch (fallbackErr) {
            console.warn(
              "[leave-session] initiateSessionDeparture fallback also failed:",
              fallbackErr
            );
            pushLocalToast({
              title: "Couldn't leave lesson",
              description: msg,
              type: NOTIFICATION_TYPES.TRANSCATIONAL,
            });
            endCallThenOpenPostCall();
          }
        } finally {
          setLeaveBusy(false);
        }
      })();
    },
    [
      clearTraineeBooking,
      clearTrainerIncoming,
      departure.clearPrompt,
      endCall,
      leaveCall,
      endCallThenOpenPostCall,
      finishSessionWithReason,
      isTrainer,
      lessonId,
      lessonTimerStatus,
      offerLeave,
      onDepartureInitiated,
      onDepartureRefused,
      pushLocalToast,
    ]
  );

  return {
    handoffOpen,
    setHandoffOpen,
    handoffSummary,
    handoffLoading,
    wrapUpOpen,
    setWrapUpOpen,
    ratingDoneThisSession,
    setRatingDoneThisSession,
    gamePlanOpenedFromWrapUpRef,
    postCallFlowStartedRef,
    postCallFlowStarted,
    setPostCallFlowStarted,
    ratingsOpen,
    setRatingsOpen,
    awaitingPartnerEnd,
    setAwaitingPartnerEnd,
    awaitingPartnerTimedOut,
    partnerStayedAfterDeparture,
    setPartnerStayedAfterDeparture,
    rejoinBlockedDismissed,
    setRejoinBlockedDismissed,
    endedNotice,
    dismissEndedNotice,
    leaveReasonOpen,
    setLeaveReasonOpen,
    endPartnerReasonOpen,
    setEndPartnerReasonOpen,
    leaveBusy,
    submitLeaveReason,
    openHandoff,
    continueAfterWrapUp,
    openPostCallFlow,
    skipWaitingAndEnd,
    rejoinLostConnection,
    leaveLostConnection,
    departure: {
      ...departure,
      // A partner who left was in the lesson, so only the start time can block End.
      endBlockedHint:
        lessonEndBlock(session, true, endCheckTime()) === "not_started"
          ? departureNotStartedHint()
          : null,
    },
    initiatorCanSkipWaiting,
    confirmExit,
    finishSessionWithReason,
  };
}
