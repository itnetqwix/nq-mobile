import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import type { Socket } from "socket.io-client";
import { SESSION_DEPARTURE_SOCKET_EVENTS } from "../../lib/sessions/sessionContract";
import {
  fetchSessionDepartureStatus,
  raiseSessionDepartureConcern,
  respondSessionDeparture,
  isSessionEndedFromDeparture,
  type SessionDepartureStatus,
} from "../home/api/homeApi";
import { shouldShowDeparturePrompt } from "./sessionDeparturePromptLogic";
import { displayNameOrRole } from "../../lib/intl/terminology";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";

export type SessionDeparturePrompt = {
  sessionId: string;
  departedRole: "trainer" | "trainee";
  departedUserId?: string | null;
  departedDisplayName: string;
  rejoinDeadlineAt: string | null;
  bookedEndAt: string | null;
  leaveReasonCode?: string | null;
  leaveReasonText?: string | null;
};

export { shouldShowDeparturePrompt } from "./sessionDeparturePromptLogic";

type Args = {
  socket: Socket | null;
  sessionId: string;
  myUserId: string;
  isTrainer: boolean;
  onPartnerAcceptedEnd: () => void;
  onStayedActive: (status: SessionDepartureStatus) => void;
  onRespondError?: (message: string) => void;
};

export function useSessionDeparture({
  socket,
  sessionId,
  myUserId,
  isTrainer,
  onPartnerAcceptedEnd,
  onStayedActive,
  onRespondError,
}: Args) {
  const [prompt, setPrompt] = useState<SessionDeparturePrompt | null>(null);
  const [status, setStatus] = useState<SessionDepartureStatus | null>(null);
  const [responding, setResponding] = useState(false);
  const [respondError, setRespondError] = useState<string | null>(null);
  const [raisingConcern, setRaisingConcern] = useState(false);
  const [rejoinSecondsLeft, setRejoinSecondsLeft] = useState<number | null>(null);

  const onAcceptedRef = useRef(onPartnerAcceptedEnd);
  const onStayedRef = useRef(onStayedActive);
  const onRespondErrorRef = useRef(onRespondError);
  onAcceptedRef.current = onPartnerAcceptedEnd;
  onStayedRef.current = onStayedActive;
  onRespondErrorRef.current = onRespondError;

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetchSessionDepartureStatus(sessionId);
      if (res?.departure) setStatus(res.departure);
      return res?.departure ?? null;
    } catch {
      return null;
    }
  }, [sessionId]);

  /** The status is the truth: no answer owed by me means no prompt. */
  const applyPromptFromStatus = useCallback(
    (s: SessionDepartureStatus | null | undefined) => {
      if (
        s?.pendingForUserId &&
        String(s.pendingForUserId) === String(myUserId) &&
        s.initiatedByRole
      ) {
        setPrompt({
          sessionId,
          departedRole: s.initiatedByRole,
          departedUserId: s.initiatedByUserId,
          departedDisplayName: displayNameOrRole(
            s.departedDisplayName ?? null,
            s.initiatedByRole === "trainer" ? "trainer" : "trainee"
          ),
          rejoinDeadlineAt: s.rejoinDeadlineAt,
          bookedEndAt: s.bookedEndAt,
          leaveReasonCode: s.leaveReasonCode ?? null,
          leaveReasonText: s.leaveReasonText ?? null,
        });
      } else {
        setPrompt(null);
      }
    },
    [myUserId, sessionId]
  );

  const recoverPendingPrompt = useCallback(async () => {
    try {
      const res = await fetchSessionDepartureStatus(sessionId);
      if (res?.departure) setStatus(res.departure);
      if (isSessionEndedFromDeparture(res)) {
        onAcceptedRef.current();
        return res?.departure ?? null;
      }
      const s = res?.departure;
      applyPromptFromStatus(s);
      return s ?? null;
    } catch {
      return null;
    }
  }, [applyPromptFromStatus, sessionId]);

  const applyPrompt = useCallback(
    (payload: Partial<SessionDeparturePrompt> & { departedUserId?: string | null }) => {
      if (!payload?.sessionId || String(payload.sessionId) !== String(sessionId)) return;
      if (
        !shouldShowDeparturePrompt({
          myUserId,
          departedUserId: payload.departedUserId,
        })
      ) {
        return;
      }
      setRespondError(null);
      setPrompt({
        sessionId: String(payload.sessionId),
        departedRole: (payload.departedRole as "trainer" | "trainee") ?? "trainer",
        departedUserId: payload.departedUserId ?? null,
        departedDisplayName: String(payload.departedDisplayName ?? "Partner"),
        rejoinDeadlineAt: payload.rejoinDeadlineAt ?? null,
        bookedEndAt: payload.bookedEndAt ?? null,
        leaveReasonCode: payload.leaveReasonCode ?? null,
        leaveReasonText: payload.leaveReasonText ?? null,
      });
    },
    [myUserId, sessionId]
  );

  useEffect(() => {
    if (!socket || !sessionId) return;

    const onPrompt = (payload: SessionDeparturePrompt) => {
      applyPrompt(payload);
      void refreshStatus();
    };

    const onResolved = (payload: { sessionId?: string; acceptEnd?: boolean }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId)) return;
      setPrompt(null);
      setRespondError(null);
      if (payload?.acceptEnd) onAcceptedRef.current();
    };

    const onStayed = (payload: { sessionId?: string; respondedByUserId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId)) return;
      setPrompt(null);
      void refreshStatus().then((s) => {
        // The whole room hears the answer. `respond()` has already reported my own,
        // and the one who left is not the one who stayed.
        if (!s || String(payload?.respondedByUserId) === String(myUserId)) return;
        if (String(s.initiatedByUserId) === String(myUserId)) return;
        onStayedRef.current(s);
      });
    };

    socket.on(SESSION_DEPARTURE_SOCKET_EVENTS.PROMPT, onPrompt);
    socket.on(SESSION_DEPARTURE_SOCKET_EVENTS.RESOLVED, onResolved);
    socket.on(SESSION_DEPARTURE_SOCKET_EVENTS.STAYED, onStayed);

    void refreshStatus().then((s) => {
      if (s) applyPromptFromStatus(s);
    });

    return () => {
      socket.off(SESSION_DEPARTURE_SOCKET_EVENTS.PROMPT, onPrompt);
      socket.off(SESSION_DEPARTURE_SOCKET_EVENTS.RESOLVED, onResolved);
      socket.off(SESSION_DEPARTURE_SOCKET_EVENTS.STAYED, onStayed);
    };
  }, [socket, sessionId, myUserId, applyPrompt, applyPromptFromStatus, refreshStatus]);

  /** Recover missed PROMPT after backgrounding or reconnect. */
  useEffect(() => {
    if (!sessionId) return;
    const onAppState = (next: AppStateStatus) => {
      if (next === "active") void recoverPendingPrompt();
    };
    const sub = AppState.addEventListener("change", onAppState);
    const pollId = setInterval(() => {
      if (AppState.currentState !== "active") return;
      void recoverPendingPrompt();
    }, 4000);
    return () => {
      sub.remove();
      clearInterval(pollId);
    };
  }, [recoverPendingPrompt, sessionId]);

  useEffect(() => {
    const deadline = status?.rejoinDeadlineAt ?? prompt?.rejoinDeadlineAt;
    if (!deadline || status?.stayedActiveAt == null) {
      setRejoinSecondsLeft(null);
      return;
    }
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((new Date(deadline).getTime() - Date.now()) / 1000)
      );
      setRejoinSecondsLeft(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [status?.rejoinDeadlineAt, status?.stayedActiveAt, prompt?.rejoinDeadlineAt]);

  const respond = useCallback(
    async (
      acceptEnd: boolean,
      reason?: { reasonCode?: string; reasonText?: string } | null
    ): Promise<boolean> => {
      setResponding(true);
      setRespondError(null);
      try {
        const res = await respondSessionDeparture(sessionId, acceptEnd, reason);
        if (res?.departure) setStatus(res.departure);
        setPrompt(null);
        if (res?.ended) {
          onAcceptedRef.current();
        } else if (res?.departure) {
          onStayedRef.current(res.departure);
        }
        return true;
      } catch (err: unknown) {
        const msg = getApiErrorMessage(
          err,
          "Could not update session. Check your connection and try again."
        );
        setRespondError(msg);
        onRespondErrorRef.current?.(msg);
        // A refusal often means nothing is pending any more: close the prompt if so.
        await recoverPendingPrompt();
        return false;
      } finally {
        setResponding(false);
      }
    },
    [sessionId, recoverPendingPrompt]
  );

  const raiseConcern = useCallback(async () => {
    setRaisingConcern(true);
    try {
      await raiseSessionDepartureConcern(sessionId);
      await refreshStatus();
    } finally {
      setRaisingConcern(false);
    }
  }, [sessionId, refreshStatus]);

  const showConcernButton =
    !isTrainer &&
    !!status?.canRaiseConcern &&
    !status?.concernRaisedAt;

  const waitingAfterDecline =
    !!status?.stayedActiveAt && !status?.pendingForUserId;

  useEffect(() => {
    const bookedEnd = status?.bookedEndAt;
    if (!waitingAfterDecline || !bookedEnd) return;
    const bookedEndMs = new Date(bookedEnd).getTime();
    if (Number.isNaN(bookedEndMs)) return;

    const check = () => {
      if (Date.now() >= bookedEndMs) {
        onAcceptedRef.current();
      }
    };
    check();
    const id = setInterval(check, 2000);
    return () => clearInterval(id);
  }, [waitingAfterDecline, status?.bookedEndAt]);

  return {
    prompt,
    status,
    responding,
    respondError,
    raisingConcern,
    rejoinSecondsLeft,
    showConcernButton,
    waitingAfterDecline,
    /** Only the side still in the lesson is waiting for someone. */
    showWaitingBanner: waitingAfterDecline && String(status?.initiatedByUserId) !== String(myUserId),
    respond,
    raiseConcern,
    refreshStatus,
    recoverPendingPrompt,
    clearPrompt: () => setPrompt(null),
  };
}
