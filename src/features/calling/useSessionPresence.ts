/**
 * Session presence — socket room join/leave/reconnect (backend-authoritative).
 * Mirrors web `portrait-calling/index.jsx` PARTICIPANT_LEFT / STATUS / STALE.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import { displayNameOrRole } from "../../lib/intl/terminology";

export type PartnerRole = "trainer" | "trainee";
export type PresenceBannerVariant = "info" | "warning" | "success";

export type SessionPresenceState = {
  /** From LESSON_STATE_SYNC when available; falls back to undefined until first sync. */
  trainerConnected: boolean | null;
  traineeConnected: boolean | null;
  partnerConnected: boolean;
  partnerLeftKind: PartnerRole | null;
  presenceMessage: string | null;
  presenceVariant: PresenceBannerVariant;
  partnerReconnecting: boolean;
};

type Args = {
  socket: Socket | null;
  sessionId: string;
  peerId: string;
  isTrainer: boolean;
  peerDisplayName: string;
  /** WebRTC/media connected — used only until first LESSON_STATE_SYNC arrives. */
  mediaPartnerJoined?: boolean;
  /** When false, suppress stale banners (e.g. lesson not active yet). */
  lessonActive?: boolean;
};

const TIMER_STATE_SYNC = "LESSON_STATE_SYNC";
const STALE_DEBOUNCE_MS = 6000;
const STALE_AUTO_CLEAR_MS = 15000;

function partnerRoleFromPayload(role: unknown): PartnerRole | null {
  const r = String(role ?? "").toLowerCase();
  if (r === "trainer" || r === "coach") return "trainer";
  if (r === "trainee" || r === "student" || r === "user") return "trainee";
  return null;
}

/** Name when known; otherwise Expert / Enthusiast. */
function partnerLabel(name: string, kind: PartnerRole): string {
  return displayNameOrRole(name, kind);
}

export function useSessionPresence({
  socket,
  sessionId,
  peerId,
  isTrainer,
  peerDisplayName,
  mediaPartnerJoined = false,
  lessonActive = true,
}: Args): SessionPresenceState {
  const [trainerConnected, setTrainerConnected] = useState<boolean | null>(isTrainer ? true : null);
  const [traineeConnected, setTraineeConnected] = useState<boolean | null>(isTrainer ? null : true);
  const [partnerLeftKind, setPartnerLeftKind] = useState<PartnerRole | null>(null);
  const [presenceMessage, setPresenceMessage] = useState<string | null>(null);
  const [presenceVariant, setPresenceVariant] =
    useState<PresenceBannerVariant>("info");
  const [partnerReconnecting, setPartnerReconnecting] = useState(false);

  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staleDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successDismissRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trainerConnectedRef = useRef<boolean | null>(isTrainer ? true : null);
  const traineeConnectedRef = useRef<boolean | null>(isTrainer ? null : true);
  const partnerLeftKindRef = useRef<PartnerRole | null>(null);
  const mediaPartnerJoinedRef = useRef(mediaPartnerJoined);
  const lessonActiveRef = useRef(lessonActive);

  trainerConnectedRef.current = trainerConnected;
  traineeConnectedRef.current = traineeConnected;
  partnerLeftKindRef.current = partnerLeftKind;
  mediaPartnerJoinedRef.current = mediaPartnerJoined;
  lessonActiveRef.current = lessonActive;

  const clearStaleTimer = useCallback(() => {
    if (staleTimerRef.current) {
      clearTimeout(staleTimerRef.current);
      staleTimerRef.current = null;
    }
  }, []);

  const clearStaleDebounce = useCallback(() => {
    if (staleDebounceRef.current) {
      clearTimeout(staleDebounceRef.current);
      staleDebounceRef.current = null;
    }
  }, []);

  const partnerRole: PartnerRole | null = isTrainer ? "trainee" : "trainer";

  const isPartnerConnectedInSync = useCallback(() => {
    const t = trainerConnectedRef.current;
    const tr = traineeConnectedRef.current;
    if (t == null || tr == null) return mediaPartnerJoinedRef.current;
    return isTrainer ? !!tr : !!t;
  }, [isTrainer]);

  const showSuccessThenClear = useCallback((msg: string, ms = 5000) => {
    if (successDismissRef.current) clearTimeout(successDismissRef.current);
    setPresenceMessage(msg);
    setPresenceVariant("success");
    successDismissRef.current = setTimeout(() => {
      setPresenceMessage(null);
      successDismissRef.current = null;
    }, ms);
  }, []);

  const hasPresenceSync = trainerConnected != null && traineeConnected != null;
  const partnerConnectedFromSocket = hasPresenceSync
    ? isTrainer
      ? !!traineeConnected
      : !!trainerConnected
    : mediaPartnerJoined;

  const partnerConnected =
    partnerConnectedFromSocket && partnerLeftKind == null && !partnerReconnecting;

  useEffect(() => {
    if (!socket || !sessionId) return;

    const matchesSession = (payload: { sessionId?: string }) =>
      payload?.sessionId != null && String(payload.sessionId) === String(sessionId);

    const isPeer = (userId?: string) =>
      userId != null && String(userId) === String(peerId);

    const handleStateSync = (state: {
      sessionId?: string;
      trainerConnected?: boolean;
      traineeConnected?: boolean;
    }) => {
      if (!matchesSession(state)) return;
      if (typeof state.trainerConnected === "boolean") {
        setTrainerConnected(isTrainer ? true : state.trainerConnected);
      }
      if (typeof state.traineeConnected === "boolean") {
        setTraineeConnected(isTrainer ? state.traineeConnected : true);
      }
      if (
        state.trainerConnected === true &&
        state.traineeConnected === true &&
        partnerLeftKindRef.current == null
      ) {
        clearStaleDebounce();
        clearStaleTimer();
        setPartnerReconnecting(false);
        setPresenceMessage((msg) => {
          if (
            msg?.includes("lost connection") ||
            msg?.includes("reconnect")
          ) {
            return null;
          }
          return msg;
        });
      }
    };

    const handleStatusChanged = (payload: {
      sessionId?: string;
      role?: string;
      status?: string;
      userId?: string;
      leaveKind?: string;
    }) => {
      if (!matchesSession(payload)) return;
      const role = partnerRoleFromPayload(payload.role);
      if (!role || role !== partnerRole) return;
      if (!isPeer(payload.userId)) return;

      if (payload.status === "connected") {
        setPartnerReconnecting(false);
        clearStaleTimer();
        clearStaleDebounce();
        setPartnerLeftKind((prev) => {
          if (prev != null) {
            showSuccessThenClear(`${peerDisplayName} rejoined the session.`);
          } else if (!lessonActiveRef.current && !mediaPartnerJoinedRef.current) {
            showSuccessThenClear(
              `${peerDisplayName} joined the session. Please join if you haven't yet.`,
              3500
            );
          }
          return null;
        });
        if (role === "trainer") setTrainerConnected(true);
        else setTraineeConnected(true);
        return;
      }

      if (payload.status === "disconnected") {
        setPartnerReconnecting(false);
        clearStaleDebounce();
        setPartnerLeftKind(role);
        const voluntaryLeave = payload.leaveKind === "voluntary";
        if (role === "trainer") {
          setTrainerConnected(false);
          setPresenceMessage(
            `${partnerLabel(peerDisplayName, role)} left — lesson timer paused. Waiting for them to rejoin…`
          );
        } else {
          setTraineeConnected(false);
          setPresenceMessage(
            voluntaryLeave
              ? `${partnerLabel(peerDisplayName, role)} left the session — timer is still running.`
              : `${partnerLabel(peerDisplayName, role)} lost connection — lesson timer paused. Waiting for them to rejoin…`
          );
        }
        setPresenceVariant("warning");
      }
    };

    const handleParticipantLeft = (payload: {
      sessionId?: string;
      role?: string;
      userId?: string;
      leaveKind?: string;
    }) => {
      if (!matchesSession(payload)) return;
      const role = partnerRoleFromPayload(payload.role);
      if (!role || role !== partnerRole) return;
      if (payload.userId && !isPeer(payload.userId)) return;

      clearStaleDebounce();
      setPartnerLeftKind(role);
      setPartnerReconnecting(false);
      const voluntaryLeave = payload.leaveKind === "voluntary";
      if (role === "trainer") {
        setTrainerConnected(false);
        setPresenceMessage(
          `${partnerLabel(peerDisplayName, role)} has left the session. The timer has been paused. Waiting for them to rejoin…`
        );
      } else {
        setTraineeConnected(false);
        setPresenceMessage(
          voluntaryLeave
            ? `${partnerLabel(peerDisplayName, role)} has left the session. The timer is still running.`
            : `${partnerLabel(peerDisplayName, role)} disconnected. The lesson timer has been paused. Waiting for them to rejoin…`
        );
      }
      setPresenceVariant("warning");
    };

    const applyStaleBanner = () => {
      if (!lessonActiveRef.current) return;
      if (partnerLeftKindRef.current != null) return;
      if (isPartnerConnectedInSync()) return;

      setPartnerReconnecting(true);
      setPresenceMessage(
        `${peerDisplayName} may have lost connection. Waiting for them to reconnect…`
      );
      setPresenceVariant("warning");

      clearStaleTimer();
      staleTimerRef.current = setTimeout(() => {
        staleTimerRef.current = null;
        setPartnerReconnecting(false);
        if (isPartnerConnectedInSync() && partnerLeftKindRef.current == null) {
          setPresenceMessage(null);
        }
      }, STALE_AUTO_CLEAR_MS);
    };

    const handleStale = () => {
      if (!lessonActiveRef.current) return;
      if (partnerLeftKindRef.current != null) return;
      if (isPartnerConnectedInSync()) return;

      clearStaleDebounce();
      staleDebounceRef.current = setTimeout(() => {
        staleDebounceRef.current = null;
        if (partnerLeftKindRef.current != null) return;
        if (isPartnerConnectedInSync()) return;
        applyStaleBanner();
      }, STALE_DEBOUNCE_MS);
    };

    const requestState = () => {
      socket.emit("LESSON_STATE_REQUEST", { sessionId });
    };

    socket.emit("LESSON_STATE_REQUEST", { sessionId });
    socket.on(TIMER_STATE_SYNC, handleStateSync);
    socket.on("PARTICIPANT_STATUS_CHANGED", handleStatusChanged);
    socket.on("PARTICIPANT_LEFT", handleParticipantLeft);
    socket.on("PARTICIPANT_STALE", handleStale);
    socket.on("connect", requestState);
    socket.on("reconnect", requestState);

    return () => {
      clearStaleTimer();
      clearStaleDebounce();
      if (successDismissRef.current) clearTimeout(successDismissRef.current);
      socket.off(TIMER_STATE_SYNC, handleStateSync);
      socket.off("PARTICIPANT_STATUS_CHANGED", handleStatusChanged);
      socket.off("PARTICIPANT_LEFT", handleParticipantLeft);
      socket.off("PARTICIPANT_STALE", handleStale);
      socket.off("connect", requestState);
      socket.off("reconnect", requestState);
    };
  }, [
    socket,
    sessionId,
    peerId,
    isTrainer,
    peerDisplayName,
    partnerRole,
    clearStaleTimer,
    clearStaleDebounce,
    showSuccessThenClear,
    isPartnerConnectedInSync,
  ]);

  const dismissPresenceBanner = useCallback(() => {
    if (successDismissRef.current) {
      clearTimeout(successDismissRef.current);
      successDismissRef.current = null;
    }
    setPresenceMessage(null);
  }, []);

  useEffect(() => {
    if (trainerConnected !== true || traineeConnected !== true) return;
    setPartnerReconnecting(false);
    setPresenceMessage((msg) => {
      if (!msg) return null;
      if (
        msg.includes("lost connection") ||
        msg.includes("reconnect") ||
        msg.includes("Waiting for them")
      ) {
        return null;
      }
      return msg;
    });
  }, [trainerConnected, traineeConnected]);

  useEffect(() => {
    if (!partnerConnected) return;
    if (presenceVariant !== "success") return;
    dismissPresenceBanner();
  }, [partnerConnected, presenceVariant, dismissPresenceBanner]);

  return {
    trainerConnected,
    traineeConnected,
    partnerConnected,
    partnerLeftKind,
    presenceMessage,
    presenceVariant,
    partnerReconnecting,
  };
}
