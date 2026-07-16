import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useAuth } from "../../auth/context/AuthContext";
import { useNotifications, NOTIFICATION_TYPES } from "../notifications/NotificationContext";
import { queryKeys } from "../../lib/queryKeys";
import { useSocket } from "../socket/SocketContext";
import { getActiveChatConversation } from "../chats/lib/activeChatConversation";

function resolveSenderId(msg: Record<string, unknown>): string {
  const sender = msg.senderId;
  if (!sender) return "";
  if (typeof sender === "string") return sender;
  if (typeof sender === "object" && sender !== null && "_id" in sender) {
    return String((sender as { _id?: unknown })._id ?? "");
  }
  return String(sender);
}

function messagePreview(msg: Record<string, unknown>): string {
  const content = String(msg.content ?? "").trim();
  if (content) {
    return content.length > 80 ? `${content.slice(0, 77)}...` : content;
  }
  const type = String(msg.type ?? "text");
  return type === "text" ? "Sent you a message" : `[${type}]`;
}

/**
 * Global chat listener: refreshes the inbox list and shows a WhatsApp-style
 * toast (sender name + preview) when a message arrives outside the open chat.
 */
export function ChatNotificationBridge() {
  const { socket } = useSocket();
  const { user } = useAuth();
  const { pushLocalToast } = useNotifications();
  const queryClient = useQueryClient();
  const currentUserId = String(user?._id ?? "");
  const recentIdsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!socket || !currentUserId) return;

    const onMessage = (msg: Record<string, unknown>) => {
      const conversationId = String(msg.conversationId ?? "");
      const messageId = String(msg._id ?? msg.clientMessageId ?? "");
      const senderId = resolveSenderId(msg);
      if (!conversationId || !senderId || senderId === currentUserId) return;

      void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      if (messageId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.chats.messages(conversationId),
        });
      }

      if (getActiveChatConversation() === conversationId) return;

      const dedupeKey = messageId || `${conversationId}:${String(msg.createdAt ?? "")}`;
      const now = Date.now();
      const last = recentIdsRef.current.get(dedupeKey);
      if (last && now - last < 15_000) return;
      recentIdsRef.current.set(dedupeKey, now);

      const senderObj =
        typeof msg.senderId === "object" && msg.senderId !== null
          ? (msg.senderId as Record<string, unknown>)
          : null;
      const senderName = String(
        senderObj?.fullname ?? msg.senderName ?? "New message"
      );

      pushLocalToast({
        title: senderName,
        description: messagePreview(msg),
        sender: {
          _id: senderId,
          name: senderName,
          profile_picture:
            (senderObj?.profile_picture as string | null | undefined) ?? null,
        },
        bookingInfo: {
          kind: "chat_message",
          category: "messages",
          conversationId,
          senderId,
          senderName,
        },
        type: NOTIFICATION_TYPES.DEFAULT,
      });
    };

    socket.on("CHAT_MESSAGE", onMessage);
    return () => {
      socket.off("CHAT_MESSAGE", onMessage);
    };
  }, [socket, currentUserId, queryClient, pushLocalToast]);

  return null;
}
