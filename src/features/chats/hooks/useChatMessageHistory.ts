import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { isNetworkOnline } from "../../../lib/networkStatusStore";
import { queryKeys } from "../../../lib/queryKeys";
import { zeroConversationUnreadInCache } from "../lib/chatUnreadCache";
import {
  CHAT_MESSAGES_PAGE_SIZE,
  fetchChatMessagesPage,
} from "../api/chatActionsApi";
import {
  readCachedChatMessages,
  writeCachedChatMessages,
} from "../lib/chatHistoryCache";
import type { ChatMessage } from "../lib/chatMessageModel";
import { mergeLatestMessagePage } from "../lib/mergeLatestMessagePage";

export function useChatMessageHistory(
  conversationId: string,
  /** Reads current visibility at fetch time; omit to always mark read. */
  isActiveRef?: { current: boolean }
) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const messagesKey = queryKeys.chats.messages(conversationId);

  const {
    data: serverMessages = [],
    isLoading: messagesLoading,
    isError: messagesError,
    refetch: refetchMessages,
  } = useQuery<ChatMessage[]>({
    queryKey: messagesKey,
    queryFn: async () => {
      try {
        const visible = isActiveRef ? isActiveRef.current : true;
        const fresh = (await fetchChatMessagesPage(
          conversationId,
          1,
          CHAT_MESSAGES_PAGE_SIZE,
          visible
        )) as ChatMessage[];
        // Refetches only return the newest page — keep any older pages already loaded
        // instead of resetting pagination and the scroll position with them.
        const previous = queryClient.getQueryData<ChatMessage[]>(messagesKey);
        const rows = mergeLatestMessagePage(previous, fresh, CHAT_MESSAGES_PAGE_SIZE);
        await writeCachedChatMessages(conversationId, rows);
        if (!previous?.length) {
          setPage(1);
          setHasMoreOlder(fresh.length >= CHAT_MESSAGES_PAGE_SIZE);
        }
        // The REST call above already marked these messages read server-side
        // — reflect that in the chat-list badge immediately instead of
        // waiting for the next 25s conversations poll.
        if (visible) zeroConversationUnreadInCache(queryClient, conversationId);
        return rows as ChatMessage[];
      } catch {
        if (!isNetworkOnline()) {
          const cached = await readCachedChatMessages(conversationId);
          if (cached) {
            setHasMoreOlder(false);
            return cached as ChatMessage[];
          }
        }
        throw new Error("Failed to load messages");
      }
    },
    enabled: !!conversationId,
    staleTime: 10_000,
    // Sockets push new messages; this is only a safety net for a missed event.
    refetchInterval: isNetworkOnline() ? 60_000 : false,
  });

  const loadEarlierMessages = useCallback(async () => {
    if (!conversationId || !hasMoreOlder || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const nextPage = page + 1;
      const older = await fetchChatMessagesPage(
        conversationId,
        nextPage,
        CHAT_MESSAGES_PAGE_SIZE
      );
      if (older.length < CHAT_MESSAGES_PAGE_SIZE) {
        setHasMoreOlder(false);
      }
      queryClient.setQueryData<ChatMessage[]>(messagesKey, (prev) => {
        const existing = prev ?? [];
        const seen = new Set(existing.map((m) => m._id));
        const merged = [
          ...(older as ChatMessage[]).filter((m) => !seen.has(m._id)),
          ...existing,
        ];
        return merged;
      });
      setPage(nextPage);
    } catch {
      /* keep button enabled for retry */
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, hasMoreOlder, loadingOlder, messagesKey, page, queryClient]);

  const patchServerMessages = useCallback(
    (updater: (rows: ChatMessage[]) => ChatMessage[]) => {
      queryClient.setQueryData<ChatMessage[]>(messagesKey, (old) =>
        updater(old ?? [])
      );
    },
    [messagesKey, queryClient]
  );

  return {
    serverMessages,
    messagesLoading,
    messagesError,
    refetchMessages,
    hasMoreOlder,
    loadingOlder,
    loadEarlierMessages,
    patchServerMessages,
    messagesKey,
  };
}
