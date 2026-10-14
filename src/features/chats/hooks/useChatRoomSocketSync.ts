import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { Socket } from "socket.io-client";
import { mergeOutgoingStatus } from "../lib/chatDeliveryState";
import type { ChatMessage, SenderRef } from "../lib/chatMessageModel";
import {
  flushOfflineChatQueue,
  subscribeOfflineChatQueueEvents,
} from "../lib/offlineChatQueue";
import { queryKeys } from "../../../lib/queryKeys";

type Args = {
  socket: Socket | null;
  isConnected: boolean;
  conversationId: string;
  currentUserId: string;
  queryClient: QueryClient;
  messagesKey: readonly unknown[];
  setLocalMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  resolveSenderId: (sender: SenderRef) => string;
  onDisappearingTtlChange?: (minutes: number) => void;
  /** Thread is visible (focused + app foregrounded). Read receipts are only sent while true. */
  active: boolean;
  activeRef: { current: boolean };
};

export function useChatRoomSocketSync({
  socket,
  isConnected,
  conversationId,
  currentUserId,
  queryClient,
  messagesKey,
  setLocalMessages,
  resolveSenderId,
  onDisappearingTtlChange,
  active,
  activeRef,
}: Args) {
  // Mark read on open and again each time the thread becomes visible.
  useEffect(() => {
    if (!socket || !conversationId || !currentUserId || !active) return;
    socket.emit("CHAT_READ", { conversationId, readerId: currentUserId });
  }, [socket, conversationId, currentUserId, active]);

  useEffect(() => {
    if (!socket || !conversationId) return;

    const patchRows = (updater: (m: ChatMessage) => ChatMessage) => {
      setLocalMessages((prev) => prev.map(updater));
      queryClient.setQueryData<ChatMessage[]>(messagesKey, (old) =>
        old?.map(updater) ?? old
      );
    };

    const handleDelivered = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      const ids = data.messageIds ? data.messageIds : data.messageId ? [data.messageId] : [];
      if (!ids.length) return;
      patchRows((m) => {
        if (resolveSenderId(m.senderId) !== currentUserId) return m;
        if (!ids.includes(m._id)) return m;
        return { ...m, status: mergeOutgoingStatus(m.status, "delivered") };
      });
    };

    const handleRead = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      const readerId = data?.readerId ? String(data.readerId) : null;
      if (readerId && readerId === currentUserId) return;
      const ids = data.messageIds
        ? data.messageIds.map(String)
        : data.messageId
          ? [String(data.messageId)]
          : null;
      patchRows((m) => {
        if (resolveSenderId(m.senderId) !== currentUserId) return m;
        if (ids && !ids.includes(m._id)) return m;
        return { ...m, status: mergeOutgoingStatus(m.status, "read") };
      });
    };

    socket.on("CHAT_DELIVERED", handleDelivered);
    socket.on("CHAT_READ", handleRead);
    return () => {
      socket.off("CHAT_DELIVERED", handleDelivered);
      socket.off("CHAT_READ", handleRead);
    };
  }, [socket, conversationId, currentUserId, messagesKey, queryClient, resolveSenderId, setLocalMessages]);

  useEffect(() => {
    if (!socket || !conversationId || !isConnected) return;

    const handleReceive = (msg: any) => {
      if (msg?.conversationId !== conversationId) return;
      setLocalMessages((prev) => {
        if (prev.some((m) => m._id === msg._id)) return prev;
        if (msg?.clientMessageId && prev.some((m) => m._id === msg.clientMessageId)) {
          return prev.map((m) =>
            m._id === msg.clientMessageId
              ? { ...msg, status: msg.status ?? "sent", pending: false }
              : m
          );
        }
        return [...prev, msg];
      });
      queryClient.invalidateQueries({ queryKey: messagesKey });
      if (msg?.senderId && String(msg.senderId) !== currentUserId && msg?._id) {
        socket.emit("CHAT_DELIVERED", {
          messageIds: [String(msg._id)],
          conversationId,
        });
      }
      if (activeRef.current) {
        socket.emit("CHAT_READ", { conversationId, readerId: currentUserId });
      }
    };

    socket.on("CHAT_MESSAGE", handleReceive);
    socket.emit("JOIN_CHAT", { conversationId });
    return () => {
      socket.off("CHAT_MESSAGE", handleReceive);
      socket.emit("LEAVE_CHAT", { conversationId });
    };
  }, [
    socket,
    conversationId,
    currentUserId,
    isConnected,
    messagesKey,
    queryClient,
    setLocalMessages,
    activeRef,
  ]);

  useEffect(() => {
    if (!socket || !conversationId) return;

    const patchMessages = (updater: (m: ChatMessage) => ChatMessage | null) => {
      const apply = (list: ChatMessage[]) =>
        list.map(updater).filter((m): m is ChatMessage => m != null);
      setLocalMessages((prev) => apply(prev));
      queryClient.setQueryData<ChatMessage[]>(messagesKey, (old) =>
        old ? apply(old) : old
      );
    };

    const handleEdited = (data: any) => {
      if (data?.conversationId !== conversationId || !data?.messageId) return;
      patchMessages((m) =>
        m._id === String(data.messageId)
          ? { ...m, content: data.content ?? m.content, editedAt: data.editedAt ?? m.editedAt }
          : m
      );
    };
    const handleDeleted = (data: any) => {
      if (data?.conversationId !== conversationId || !data?.messageId) return;
      patchMessages((m) => (m._id === String(data.messageId) ? null : m));
    };
    const handleReaction = (data: any) => {
      if (data?.conversationId !== conversationId || !data?.messageId) return;
      patchMessages((m) =>
        m._id === String(data.messageId)
          ? { ...m, reactions: data.reactions ?? m.reactions }
          : m
      );
    };
    const handlePinned = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.chats.pinned(conversationId),
      });
    };
    const handleConversationUpdated = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      if (typeof data.disappearingTtlMinutes === "number") {
        onDisappearingTtlChange?.(data.disappearingTtlMinutes);
      }
    };
    const handleTranscriptReady = (data: any) => {
      if (data?.conversationId !== conversationId || !data?.messageId) return;
      patchMessages((m) =>
        m._id === String(data.messageId)
          ? { ...m, transcript: data.transcript ?? m.transcript, transcriptStatus: "done" }
          : m
      );
    };

    socket.on("CHAT_MESSAGE_EDITED", handleEdited);
    socket.on("CHAT_MESSAGE_DELETED", handleDeleted);
    socket.on("CHAT_REACTION_UPDATED", handleReaction);
    socket.on("CHAT_PINNED", handlePinned);
    socket.on("CHAT_CONVERSATION_UPDATED", handleConversationUpdated);
    socket.on("CHAT_TRANSCRIPT_READY", handleTranscriptReady);
    return () => {
      socket.off("CHAT_MESSAGE_EDITED", handleEdited);
      socket.off("CHAT_MESSAGE_DELETED", handleDeleted);
      socket.off("CHAT_REACTION_UPDATED", handleReaction);
      socket.off("CHAT_PINNED", handlePinned);
      socket.off("CHAT_CONVERSATION_UPDATED", handleConversationUpdated);
      socket.off("CHAT_TRANSCRIPT_READY", handleTranscriptReady);
    };
  }, [
    conversationId,
    messagesKey,
    onDisappearingTtlChange,
    queryClient,
    setLocalMessages,
    socket,
  ]);

  useEffect(() => {
    if (isConnected) void flushOfflineChatQueue();
  }, [isConnected]);

  useEffect(() => {
    void flushOfflineChatQueue();
    const unsub = subscribeOfflineChatQueueEvents((event) => {
      if (event.type === "failed") {
        if (event.clientId) {
          setLocalMessages((prev) =>
            prev.map((m) =>
              m._id === event.clientId
                ? { ...m, status: "failed" as const, pending: false }
                : m
            )
          );
        }
        return;
      }
      if (event.type !== "sent") return;
      const msg = event.message as ChatMessage;
      if (msg.conversationId && msg.conversationId !== conversationId) return;
      setLocalMessages((prev) => {
        const hasServer = prev.some((m) => m._id === msg._id);
        if (hasServer) return prev;
        const replaced = prev.map((m) =>
          m._id === event.clientId
            ? { ...msg, status: "sent" as const, pending: false }
            : m
        );
        if (replaced.some((m) => m._id === msg._id)) return replaced;
        return [
          ...replaced.filter((m) => m._id !== event.clientId),
          { ...msg, status: "sent", pending: false },
        ];
      });
      queryClient.invalidateQueries({ queryKey: messagesKey });
      queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
    });
    return unsub;
  }, [conversationId, messagesKey, queryClient, setLocalMessages]);
}
