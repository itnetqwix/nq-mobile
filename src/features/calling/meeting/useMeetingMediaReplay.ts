import { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";

import { CALL_EVENTS } from "../callEvents";

type UseMeetingMediaReplayArgs = {
  socket: Socket | null;
  isTrainer: boolean;
  lessonId: string;
  myId: string;
  peerId: string;
  cameraEnabled: boolean;
  replayClipSocketState: () => void;
  replayLayoutState: () => void;
  replayDrawingSocketState: () => void;
  replayRecordingRef: React.MutableRefObject<() => void>;
};

/** Socket connect/reconnect media-state replay for trainer ↔ trainee parity. */
export function useMeetingMediaReplay({
  socket,
  isTrainer,
  lessonId,
  myId,
  peerId,
  cameraEnabled,
  replayClipSocketState,
  replayLayoutState,
  replayDrawingSocketState,
  replayRecordingRef,
}: UseMeetingMediaReplayArgs) {
  const cameraEnabledRef = useRef(cameraEnabled);
  useEffect(() => {
    cameraEnabledRef.current = cameraEnabled;
  }, [cameraEnabled]);

  useEffect(() => {
    if (!socket) return;

    const replayTrainerState = () => {
      if (!isTrainer) return;
      replayClipSocketState();
      replayLayoutState();
      replayDrawingSocketState();
      replayRecordingRef.current();
      socket.emit(CALL_EVENTS.STOP_FEED, {
        feedStatus: cameraEnabledRef.current,
        userInfo: { from_user: myId, to_user: peerId, sessionId: lessonId },
      });
    };

    const requestMediaReplay = () => {
      if (isTrainer) return;
      socket.emit("LESSON_MEDIA_REPLAY_REQUEST", { sessionId: lessonId });
    };

    const handleMediaReplayRequest = (payload: { sessionId?: string }) => {
      if (!isTrainer) return;
      if (String(payload?.sessionId) !== String(lessonId)) return;
      replayTrainerState();
    };

    socket.on("connect", replayTrainerState);
    socket.on("reconnect", replayTrainerState);
    socket.on("connect", requestMediaReplay);
    socket.on("reconnect", requestMediaReplay);
    socket.on("LESSON_MEDIA_REPLAY_REQUEST", handleMediaReplayRequest);
    return () => {
      socket.off("connect", replayTrainerState);
      socket.off("reconnect", replayTrainerState);
      socket.off("connect", requestMediaReplay);
      socket.off("reconnect", requestMediaReplay);
      socket.off("LESSON_MEDIA_REPLAY_REQUEST", handleMediaReplayRequest);
    };
  }, [
    socket,
    isTrainer,
    lessonId,
    myId,
    peerId,
    replayClipSocketState,
    replayLayoutState,
    replayDrawingSocketState,
    replayRecordingRef,
  ]);
}
