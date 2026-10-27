import { useEffect, useMemo, useState } from "react";
import { useSocket } from "../../socket/SocketContext";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import {
  idsFromPresencePayload,
  type PresencePayload,
} from "../../../lib/presence/ingestPresencePayload";

export type PartnerPresenceSeed = {
  isOnline?: boolean;
  lastSeen?: string | null;
};

type Args = {
  partnerId: string | undefined;
  enabled: boolean;
  seed?: PartnerPresenceSeed | null;
};

function parseLastSeenFromPayload(data: PresencePayload): string | null {
  const raw = (data as { lastSeen?: unknown }).lastSeen;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString();
  return null;
}

/**
 * 1:1 chat partner presence: socket live state + optional REST seed from the inbox row.
 */
export function useChatPartnerPresence({ partnerId, enabled, seed }: Args) {
  const { socket } = useSocket();
  const { isOnline: isUserOnline } = useOnlinePresence();
  const [socketSaysOffline, setSocketSaysOffline] = useState(false);
  const [lastSeenOverride, setLastSeenOverride] = useState<string | null>(null);

  const pid = partnerId ? String(partnerId) : "";

  useEffect(() => {
    setSocketSaysOffline(false);
    setLastSeenOverride(null);
  }, [pid]);

  useEffect(() => {
    if (!enabled || !socket || !pid) return;

    const onPresence = (data: PresencePayload) => {
      const parsed = idsFromPresencePayload(data);
      if (parsed.mode === "delta" && parsed.userId === pid) {
        if (parsed.online) {
          setSocketSaysOffline(false);
        } else {
          setSocketSaysOffline(true);
          const fromPayload = parseLastSeenFromPayload(data);
          if (fromPayload) setLastSeenOverride(fromPayload);
        }
      }
    };

    socket.on("userStatus", onPresence);
    socket.on("onlineUser", onPresence);
    return () => {
      socket.off("userStatus", onPresence);
      socket.off("onlineUser", onPresence);
    };
  }, [enabled, socket, pid]);

  const socketOnline = enabled && pid ? isUserOnline(pid) : false;
  const seedOnline = !!(enabled && seed?.isOnline);

  const partnerOnline = useMemo(() => {
    if (!enabled || !pid) return false;
    if (socketOnline) return true;
    if (socketSaysOffline) return false;
    return seedOnline;
  }, [enabled, pid, socketOnline, socketSaysOffline, seedOnline]);

  const partnerLastSeen = useMemo(() => {
    if (!enabled) return null;
    if (partnerOnline) return null;
    if (lastSeenOverride) return lastSeenOverride;
    const s = seed?.lastSeen;
    if (typeof s === "string" && s.trim()) return s.trim();
    return null;
  }, [enabled, partnerOnline, lastSeenOverride, seed?.lastSeen]);

  return { partnerOnline, partnerLastSeen };
}
