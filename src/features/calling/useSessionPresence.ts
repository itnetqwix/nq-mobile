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

/**
 * The clock behaves differently by role, so the banner has to say which one is
 * happening — "they left" alone leaves the other person guessing whether they
 * are still being billed.
 */
function leaveMessage(
  role: PartnerRole,
  peerDisplayName: string,
  leaveKind: string | undefined,
  graceSeconds: number,
  timerPaused: boolean
): string {
  const who = partnerLabel(peerDisplayName, role);
  if (role === "trainer") {
    return `${who} left — lesson timer paused. Waiting for them to rejoin…`;
  }
  const how = leaveKind === "voluntary" ? "left the session" : "lost connection";
  if (graceSeconds > 0) {
    return `${who} ${how} — lesson timer paused for ${graceSeconds}s while they rejoin.`;
  }
  // A deliberate leave holds the clock with no restart time.
  return timerPaused
    ? `${who} ${how} — lesson timer paused. Waiting for them to rejoin…`
    : `${who} ${how} — lesson timer is still running.`;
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

  const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staleDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successDismissRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trainerConnectedRef = useRef<boolean | null>(isTrainer ? true : null);
  const traineeConnectedRef = useRef<boolean | null>(isTrainer ? null : true);
  const partnerLeftKindRef = useRef<PartnerRole | null>(null);
  const partnerReconnectingRef = useRef(false);
  const mediaPartnerJoinedRef = useRef(mediaPartnerJoined);
  const lessonActiveRef = useRef(lessonActive);

  trainerConnectedRef.current = trainerConnected;
  traineeConnectedRef.current = traineeConnected;
  partnerLeftKindRef.current = partnerLeftKind;
  partnerReconnectingRef.current = partnerReconnecting;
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

  const clearGraceTimer = useCallback(() => {
    if (graceTimerRef.current) {
      clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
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

    /** Say what the clock is doing while they are away, and keep saying it
     *  honestly once the grace runs out. Shared by the drop's clock-hold beat
     *  and the confirmed leave — the clock reads the same in both. */
    const showLeaveCopy = (
      role: PartnerRole,
      leaveKind: string | undefined,
      graceEndsAt: string | null,
      timerPaused: boolean
    ) => {
      clearGraceTimer();
      const remaining = graceEndsAt
        ? new Date(graceEndsAt).getTime() - Date.now()
        : -1;
      setPresenceMessage(
        leaveMessage(role, peerDisplayName, leaveKind, Math.round(remaining / 1000), timerPaused)
      );
      setPresenceVariant("warning");

      // The server restarts the clock at the deadline whether or not they came
      // back, so the banner has to stop claiming the lesson is still paused.
      if (remaining <= 0) return;
      graceTimerRef.current = setTimeout(() => {
        graceTimerRef.current = null;
        if (partnerLeftKindRef.current == null && !partnerReconnectingRef.current) {
          return;
        }
        setPresenceMessage(
          `${partnerLabel(peerDisplayName, role)} has not rejoined — lesson timer is running again.`
        );
        setPresenceVariant("warning");
      }, remaining);
    };

    /** One place to react to "they are gone", however the server phrased it. */
    const applyPartnerLeft = (
      role: PartnerRole,
      leaveKind: string | undefined,
      graceEndsAt: string | null,
      timerPaused: boolean
    ) => {
      clearStaleDebounce();
      setPartnerLeftKind(role);
      setPartnerReconnecting(false);
      if (role === "trainer") setTrainerConnected(false);
      else setTraineeConnected(false);
      showLeaveCopy(role, leaveKind, graceEndsAt, timerPaused);
    };

    const handleStatusChanged = (payload: {
      sessionId?: string;
      role?: string;
      status?: string;
      userId?: string;
      leaveKind?: string;
      timerPaused?: boolean;
      rejoinGraceEndsAt?: string | null;
    }) => {
      if (!matchesSession(payload)) return;
      const role = partnerRoleFromPayload(payload.role);
      if (!role || role !== partnerRole) return;
      if (!isPeer(payload.userId)) return;

      // Server saw their socket drop and is holding the seat. Say so now
      // rather than leaving a frozen tile unexplained until the grace expires.
      if (payload.status === "reconnecting") {
        if (partnerLeftKindRef.current != null) return;
        clearStaleDebounce();
        setPartnerReconnecting(true);
        // Second beat of the same drop: the clock has now reacted. Switch from
        // "waiting" to what the timer actually did, so nobody has to guess
        // whether this silence is costing them.
        if (payload.timerPaused) {
          showLeaveCopy(role, payload.leaveKind, payload.rejoinGraceEndsAt ?? null, true);
          return;
        }
        setPresenceMessage(
          `${partnerLabel(peerDisplayName, role)} lost connection. Waiting for them to reconnect…`
        );
        // Mid-lesson drop/rejoin is expected status, not a hard failure.
        setPresenceVariant("info");
        return;
      }

      if (payload.status === "connected") {
        setPartnerReconnecting(false);
        clearGraceTimer();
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
        applyPartnerLeft(
          role,
          payload.leaveKind,
          payload.rejoinGraceEndsAt ?? null,
          !!payload.timerPaused
        );
      }
    };

    const handleParticipantLeft = (payload: {
      sessionId?: string;
      role?: string;
      userId?: string;
      leaveKind?: string;
      timerPaused?: boolean;
      rejoinGraceEndsAt?: string | null;
    }) => {
      if (!matchesSession(payload)) return;
      const role = partnerRoleFromPayload(payload.role);
      if (!role || role !== partnerRole) return;
      if (payload.userId && !isPeer(payload.userId)) return;

      applyPartnerLeft(
        role,
        payload.leaveKind,
        payload.rejoinGraceEndsAt ?? null,
        !!payload.timerPaused
      );
    };

    const applyStaleBanner = () => {
      if (!lessonActiveRef.current) return;
      if (partnerLeftKindRef.current != null) return;
      if (isPartnerConnectedInSync()) return;

      setPartnerReconnecting(true);
      setPresenceMessage(
        `${peerDisplayName} may have lost connection. Waiting for them to reconnect…`
      );
      setPresenceVariant("info");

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
      clearGraceTimer();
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
    clearGraceTimer,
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
    clearGraceTimer();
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
  }, [trainerConnected, traineeConnected, clearGraceTimer]);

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
