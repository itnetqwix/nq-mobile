import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Socket } from "socket.io-client";

import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
} from "../../notifications/NotificationContext";
import type { SessionWarningKind } from "../components/SessionTimeWarningModal";
import {
  escrowMilestoneFromTimerWarning,
  type EscrowMilestone,
} from "../escrowMilestone";

type ExtensionPhase = string;

export function useMeetingTimeWarnings({
  isTrainer,
  extensionPhase,
  peerDisplayName,
  pushLocalToast,
  socket,
  lessonId,
}: {
  isTrainer: boolean;
  extensionPhase: ExtensionPhase;
  peerDisplayName: string;
  pushLocalToast: (toast: any) => void;
  socket: Socket | null;
  lessonId: string;
}) {
  const [traineeExtendOpen, setTraineeExtendOpen] = useState(false);
  useEffect(() => {
    if (isTrainer) return;
    if (
      extensionPhase === "awaiting_trainer" ||
      extensionPhase === "awaiting_payment" ||
      extensionPhase === "paying"
    ) {
      setTraineeExtendOpen(true);
    } else if (
      extensionPhase === "applied" ||
      extensionPhase === "rejected" ||
      extensionPhase === "expired" ||
      extensionPhase === "cancelled"
    ) {
      const id = setTimeout(() => setTraineeExtendOpen(false), 2500);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [isTrainer, extensionPhase]);

  const [activeWarning, setActiveWarning] = useState<SessionWarningKind | null>(
    null
  );
  const seenWarningsRef = useRef<Set<SessionWarningKind>>(new Set());
  const [escrowMilestone, setEscrowMilestone] =
    useState<EscrowMilestone>("session_active");

  const extensionUiBlocking = useMemo(() => {
    return (
      traineeExtendOpen ||
      extensionPhase === "awaiting_trainer" ||
      extensionPhase === "awaiting_payment" ||
      extensionPhase === "paying"
    );
  }, [traineeExtendOpen, extensionPhase]);

  useEffect(() => {
    if (extensionUiBlocking) {
      setActiveWarning(null);
    }
  }, [extensionUiBlocking]);

  const timeWarningVisible = activeWarning != null && !extensionUiBlocking;

  const onTimerCrossThreshold = useCallback(
    (key: "five" | "two" | "one" | "thirty") => {
      const partner = peerDisplayName;
      if (key === "five" || key === "two") {
        if (seenWarningsRef.current.has(key)) return;
        if (extensionUiBlocking) return;
        seenWarningsRef.current.add(key);
        setEscrowMilestone(
          key === "five" ? "ending_soon_five" : "ending_soon_two"
        );
        setActiveWarning(key);
        return;
      }
      if (key === "one") {
        pushLocalToast({
          title: NOTIFICATION_TITLES.oneMinuteRemaining,
          description: `1 minute remaining. Wrap up gracefully.`,
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
        });
      } else if (key === "thirty") {
        pushLocalToast({
          title: NOTIFICATION_TITLES.oneMinuteRemaining,
          description: `30 seconds remaining with ${partner}.`,
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
        });
      }
    },
    [pushLocalToast, peerDisplayName, extensionUiBlocking]
  );

  useEffect(() => {
    if (!socket) return;
    const onExtended = (data: any) => {
      if (!data || String(data.sessionId) !== String(lessonId)) return;
      seenWarningsRef.current = new Set();
      setEscrowMilestone("session_active");
    };
    socket.on("LESSON_TIMER_EXTENDED", onExtended);
    return () => {
      socket.off("LESSON_TIMER_EXTENDED", onExtended);
    };
  }, [socket, lessonId]);

  useEffect(() => {
    if (!socket) return;
    const onWarning = (data: {
      sessionId?: string;
      kind?: string;
      escrow_milestone?: EscrowMilestone;
    }) => {
      if (String(data?.sessionId) !== String(lessonId)) return;
      const kind = data?.kind;
      const fromPayload = data?.escrow_milestone;
      if (
        fromPayload === "ending_soon_five" ||
        fromPayload === "ending_soon_two"
      ) {
        setEscrowMilestone(fromPayload);
      } else {
        const derived = escrowMilestoneFromTimerWarning(kind);
        if (derived) setEscrowMilestone(derived);
      }
      if (kind === "five" || kind === "two" || kind === "one" || kind === "thirty") {
        onTimerCrossThreshold(kind);
      }
    };
    socket.on("LESSON_TIME_WARNING", onWarning);
    return () => {
      socket.off("LESSON_TIME_WARNING", onWarning);
    };
  }, [socket, lessonId, onTimerCrossThreshold]);

  return {
    traineeExtendOpen,
    setTraineeExtendOpen,
    activeWarning,
    setActiveWarning,
    escrowMilestone,
    setEscrowMilestone,
    extensionUiBlocking,
    timeWarningVisible,
    onTimerCrossThreshold,
  };
}
