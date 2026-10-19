import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { fetchChatSync } from "../api/chatActionsApi";
import { applyChatSync } from "../lib/chatCacheSync";

/** Look back a little before the disconnect to absorb clock skew between device and server. */
const SKEW_MS = 10_000;
const MAX_PAGES = 5;

/**
 * After a socket drop, replay what was missed. Socket events are not queued while
 * disconnected, so previously a missed message only appeared on the 60s poll (or never,
 * if that poll was off). `/chat/sync` returns every new/edited/deleted message and receipt
 * since a timestamp in one call, for all conversations at once.
 */
export function useChatReconnectSync(isConnected: boolean, enabled: boolean) {
  const queryClient = useQueryClient();
  const everConnected = useRef(false);
  const droppedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (!isConnected) {
      if (everConnected.current && droppedAt.current === null) droppedAt.current = Date.now();
      return;
    }
    everConnected.current = true;
    const leftAt = droppedAt.current;
    if (leftAt === null) return;
    droppedAt.current = null;

    let cancelled = false;
    void (async () => {
      let since = new Date(leftAt - SKEW_MS).toISOString();
      try {
        for (let page = 0; page < MAX_PAGES && !cancelled; page++) {
          const result = await fetchChatSync(since);
          if (cancelled) return;
          applyChatSync(queryClient, result);
          if (result.reset || !result.hasMore || !result.nextSince) return;
          since = result.nextSince;
        }
      } catch {
        /* the periodic refetch remains the fallback */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected, enabled, queryClient]);
}
