/**
 * Direct TanStack Query cache patches for the chat-list unread badge.
 *
 * The conversations list previously relied entirely on its 25s
 * `refetchInterval` to reflect new/read messages — a real chat product
 * updates the badge the instant a `CHAT_MESSAGE`/read event arrives.
 * These helpers patch the cache in place; the poll stays as a
 * consistency fallback, not the primary update path.
 */
import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";

function conversationId(c: any): string {
  return String(c?._id ?? c?.id ?? "");
}

/** Bump unread + move the conversation to the top, mirroring what the
 *  server would return on next poll for an incoming message. */
export function bumpConversationOnIncoming(
  queryClient: QueryClient,
  incoming: {
    conversationId: string;
    senderId: string;
    lastMessage?: string;
    createdAt?: string;
    /** False when the thread is open on screen (it reads the message right away). Default true. */
    countUnread?: boolean;
  }
): void {
  queryClient.setQueryData<any[]>(queryKeys.chats.conversations, (prev) => {
    if (!prev) return prev;
    const idx = prev.findIndex((c) => conversationId(c) === incoming.conversationId);
    if (idx < 0) return prev; // unknown conversation — let the next poll pick it up
    const now = incoming.createdAt ?? new Date().toISOString();
    const current = prev[idx];
    const updated = {
      ...current,
      unreadCount: (current.unreadCount ?? 0) + (incoming.countUnread === false ? 0 : 1),
      lastMessage: incoming.lastMessage ?? current.lastMessage,
      lastMessageAt: now,
      lastMessageSenderId: incoming.senderId,
    };
    const next = prev.filter((_, i) => i !== idx);
    next.unshift(updated);
    return next;
  });
}

/** Called once the active room has fetched/marked history as read. */
export function zeroConversationUnreadInCache(
  queryClient: QueryClient,
  convId: string
): void {
  queryClient.setQueryData<any[]>(queryKeys.chats.conversations, (prev) => {
    if (!prev) return prev;
    let changed = false;
    const next = prev.map((c) => {
      if (conversationId(c) !== convId || !c.unreadCount) return c;
      changed = true;
      return { ...c, unreadCount: 0 };
    });
    return changed ? next : prev;
  });
}
