/**
 * Quiet trainee chip while the expert is capturing / titling a game-plan shot.
 */
import { useEffect, useState } from "react";
import type { Socket } from "socket.io-client";

import { CLIP_EVENTS, type ClipUserInfo } from "../clipEvents";

type Args = {
  socket: Socket | null;
  sessionId?: string;
  fromUserId: string;
  toUserId: string;
  isTrainer: boolean;
  active: boolean;
};

export function useMeetingScreenshotPresence({
  socket,
  sessionId,
  fromUserId,
  toUserId,
  isTrainer,
  active,
}: Args) {
  const [peerCapturing, setPeerCapturing] = useState(false);

  useEffect(() => {
    if (!isTrainer || !socket || !sessionId) return;
    const userInfo: ClipUserInfo = {
      from_user: fromUserId,
      to_user: toUserId,
    };
    socket.emit(CLIP_EVENTS.MEETING_SCREENSHOT_STATE, {
      active: !!active,
      sessionId,
      userInfo,
    });
    return () => {
      if (!socket.connected) return;
      try {
        socket.emit(CLIP_EVENTS.MEETING_SCREENSHOT_STATE, {
          active: false,
          sessionId,
          userInfo,
        });
      } catch {
        /* ignore */
      }
    };
  }, [active, fromUserId, isTrainer, sessionId, socket, toUserId]);

  useEffect(() => {
    if (isTrainer || !socket) return;
    const onState = (payload: {
      active?: boolean;
      sessionId?: string;
      userInfo?: ClipUserInfo;
    }) => {
      if (
        sessionId &&
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(sessionId)
      ) {
        return;
      }
      const from = String(payload?.userInfo?.from_user ?? "");
      if (from && from === String(fromUserId)) return;
      setPeerCapturing(!!payload?.active);
    };
    socket.on(CLIP_EVENTS.MEETING_SCREENSHOT_STATE, onState);
    return () => {
      socket.off(CLIP_EVENTS.MEETING_SCREENSHOT_STATE, onState);
      setPeerCapturing(false);
    };
  }, [fromUserId, isTrainer, sessionId, socket]);

  return { peerCapturing };
}
