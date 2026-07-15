import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import {
  NOTIFICATION_TYPES,
} from "../../notifications/NotificationContext";
import {
  fetchSessionDepartureStatus,
  initiateSessionDeparture,
  isSessionEndedFromDeparture,
} from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { reportOpsEvent } from "../../ops/opsEventsApi";
import { SESSION_DEPARTURE_SOCKET_EVENTS } from "../../../lib/sessions/sessionContract";
import {
  partnerChoseStayToastBody,
  stayedActiveToastBody,
} from "../lessonExitCopy";
import { canInitiatorSkipWaiting } from "../liveLessonPostCallLogic";
import { hasShownSessionRating } from "../postSessionRatingStore";
import {
  fetchSessionHandoffSummary,
  fetchSessionJoinReadiness,
  type SessionHandoffSummary,
} from "../sessionLiveApi";
import { useSessionDeparture } from "../useSessionDeparture";
import type { EarlyEndReasonPayload } from "../earlyEndReasons";

export function useMeetingPostCallFlow({
  socket,
  lessonId,
  myId,
  isTrainer,
  peerEndedCall,
  lessonTimerStatus,
  endCall,
  onPostCallFlowStart,
  onDepartureInitiated,
  pushLocalToast,
  refreshSessionsAfterLessonEnd,
  extensionReset,
  onPartnerAcceptedEndExtra,
}: {
  socket: Socket | null;
  lessonId: string;
  myId: string;
  isTrainer: boolean;
  peerEndedCall: boolean;
  lessonTimerStatus: string;
  endCall: () => void;
  onPostCallFlowStart: () => void;
  onDepartureInitiated?: () => void;
  pushLocalToast: (toast: any) => void;
  refreshSessionsAfterLessonEnd: () => void;
  extensionReset: () => void;
  onPartnerAcceptedEndExtra?: () => void;
}) {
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
  const [leaveReasonOpen, setLeaveReasonOpen] = useState(false);
  const [endPartnerReasonOpen, setEndPartnerReasonOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const extensionResetRef = useRef(extensionReset);
  extensionResetRef.current = extensionReset;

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

  const continueAfterWrapUp = useCallback(async () => {
    setWrapUpOpen(false);
    const already = await hasShownSessionRating(lessonId);
    if (already) {
      setRatingDoneThisSession(true);
      void openHandoff();
      return;
    }
    setRatingsOpen(true);
  }, [lessonId, openHandoff]);

  const openPostCallFlow = useCallback(async () => {
    if (postCallFlowStartedRef.current) return;
    setAwaitingPartnerEnd(false);
    postCallFlowStartedRef.current = true;
    setPostCallFlowStarted(true);
    refreshSessionsAfterLessonEnd();
    onPostCallFlowStart();
    if (!isTrainer) {
      const already = await hasShownSessionRating(lessonId);
      if (already) setRatingDoneThisSession(true);
      if (!already) setRatingsOpen(true);
      else void openHandoff();
      return;
    }
    setWrapUpOpen(true);
  }, [isTrainer, lessonId, onPostCallFlowStart, openHandoff, refreshSessionsAfterLessonEnd]);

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
    const onStayed = (payload: { sessionId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(lessonId)) return;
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
    isTrainer,
    departure.refreshStatus,
    openPostCallFlow,
    pushLocalToast,
  ]);

  useEffect(() => {
    if (!peerEndedCall) return;
    void departure.recoverPendingPrompt();
  }, [peerEndedCall, departure.recoverPendingPrompt]);

  useEffect(() => {
    if (!awaitingPartnerEnd) return;
    departure.clearPrompt();
    setEndPartnerReasonOpen(false);
  }, [awaitingPartnerEnd, departure.clearPrompt]);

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
    const id = setTimeout(() => setAwaitingPartnerTimedOut(true), 12_000);
    return () => clearTimeout(id);
  }, [awaitingPartnerEnd, postCallFlowStarted]);

  const initiatorCanSkipWaiting = canInitiatorSkipWaiting({
    awaitingPartnerTimedOut,
    partnerStayedAfterDeparture,
  });

  const confirmExit = useCallback(() => {
    setLeaveReasonOpen(true);
  }, []);

  const submitLeaveReason = useCallback(
    (reason: EarlyEndReasonPayload) => {
      void (async () => {
        setLeaveBusy(true);
        onDepartureInitiated?.();
        setPartnerStayedAfterDeparture(false);
        setAwaitingPartnerTimedOut(false);
        try {
          const depRes = await initiateSessionDeparture(lessonId, reason);
          reportOpsEvent({
            event_type: "SESSION_DEPARTURE_INITIATED",
            category: "call",
            session_id: lessonId,
            title: "User initiated session departure",
          });
          setLeaveReasonOpen(false);
          // Never show Stay/End to the leaver (room PROMPT may still arrive).
          departure.clearPrompt();
          setEndPartnerReasonOpen(false);
          if (isSessionEndedFromDeparture(depRes)) {
            endCall();
            void openPostCallFlow();
            return;
          }
          setAwaitingPartnerEnd(true);
          endCall();
        } catch (err: unknown) {
          setAwaitingPartnerEnd(false);
          const msg = getApiErrorMessage(
            err,
            "Could not leave the lesson. Check your connection and try again."
          );
          const terminal =
            /cancelled|already ended|session has ended|session not found/i.test(msg);
          if (terminal) {
            setLeaveReasonOpen(false);
            endCall();
            void openPostCallFlow();
            pushLocalToast({
              title: "Session ended",
              description: msg,
              type: NOTIFICATION_TYPES.TRANSCATIONAL,
            });
            return;
          }
          pushLocalToast({
            title: "Couldn't leave lesson",
            description: msg,
            type: NOTIFICATION_TYPES.TRANSCATIONAL,
          });
        } finally {
          setLeaveBusy(false);
        }
      })();
    },
    [
      departure.clearPrompt,
      endCall,
      lessonId,
      onDepartureInitiated,
      openPostCallFlow,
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
    leaveReasonOpen,
    setLeaveReasonOpen,
    endPartnerReasonOpen,
    setEndPartnerReasonOpen,
    leaveBusy,
    submitLeaveReason,
    openHandoff,
    continueAfterWrapUp,
    openPostCallFlow,
    departure,
    initiatorCanSkipWaiting,
    confirmExit,
  };
}
