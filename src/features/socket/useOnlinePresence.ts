import { useEffect, useState, useCallback } from "react";
import { useSocket } from "./SocketContext";
import {
  applyPresenceToIds,
  idsFromPresencePayload,
  type PresencePayload,
} from "../../lib/presence/ingestPresencePayload";

function setsEqual(a: Set<string>, b: readonly string[]): boolean {
  if (a.size !== b.length) return false;
  for (const id of b) {
    if (!a.has(id)) return false;
  }
  return true;
}

/** Tracks user ids currently online via socket `userStatus` / `onlineUser` events. */
export function useOnlinePresence() {
  const { socket } = useSocket();
  const [onlineIds, setOnlineIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!socket) {
      setOnlineIds(new Set());
      return;
    }

    const onPresence = (data: PresencePayload) => {
      const parsed = idsFromPresencePayload(data);
      if (parsed.mode === "noop") return;
      setOnlineIds((prev) => {
        const next = applyPresenceToIds([...prev], parsed);
        if (setsEqual(prev, next)) return prev;
        return new Set(next);
      });
    };

    socket.on("onlineUser", onPresence);
    socket.on("userStatus", onPresence);

    return () => {
      socket.off("onlineUser", onPresence);
      socket.off("userStatus", onPresence);
    };
  }, [socket]);

  const isOnline = useCallback(
    (userId?: string | null) => {
      if (!userId) return false;
      return onlineIds.has(String(userId));
    },
    [onlineIds]
  );

  return { onlineIds, isOnline };
}
