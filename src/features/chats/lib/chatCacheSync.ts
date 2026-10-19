import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import type { ChatSyncResult } from "../api/chatActionsApi";
import type { ChatMessage } from "./chatMessageModel";
import { upsertMessage } from "./chatMessageUpsert";

/**
 * Write a message into an already-loaded history cache. Never creates a cache
 * entry (an unopened thread fetches fresh history when opened) and never
 * refetches, which is what each incoming message used to trigger.
 */
export function upsertMessageInCache(
  queryClient: QueryClient,
  conversationId: string,
  msg: Partial<ChatMessage> & { _id: string }
): void {
  const key = queryKeys.chats.messages(conversationId);
  if (queryClient.getQueryData(key) === undefined) return;
  queryClient.setQueryData<ChatMessage[]>(key, (old) => (old ? upsertMessage(old, msg) : old));
}

/** Apply a `/chat/sync` response to the message caches and the inbox. */
export function applyChatSync(queryClient: QueryClient, result: ChatSyncResult): void {
  if (result.reset) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
    void queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] === "chatMessages",
    });
    return;
  }

  for (const m of result.messages) {
    const convId = String((m as any).conversationId ?? "");
    if (convId) upsertMessageInCache(queryClient, convId, m as any);
  }

  if (!result.conversations.length) return;
  let unknown = false;
  queryClient.setQueryData<any[]>(queryKeys.chats.conversations, (prev) => {
    if (!prev) return prev;
    const byId = new Map(prev.map((c) => [String(c?._id ?? ""), c]));
    for (const c of result.conversations) {
      const id = String((c as any)._id);
      const current = byId.get(id);
      if (!current) {
        unknown = true;
        continue;
      }
      byId.set(id, {
        ...current,
        lastMessage: (c as any).lastMessage ?? current.lastMessage,
        lastMessageAt: (c as any).lastMessageAt ?? current.lastMessageAt,
        lastMessageSenderId: (c as any).lastMessageSenderId ?? current.lastMessageSenderId,
        unreadCount: (c as any).unreadCount ?? current.unreadCount,
      });
    }
    return [...byId.values()].sort(
      (a, b) => Date.parse(b?.lastMessageAt ?? "") - Date.parse(a?.lastMessageAt ?? "") || 0
    );
  });
  // A conversation we have never seen (new chat while offline) needs the full list.
  if (unknown) void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
}
