import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useAuth } from "../auth/context/AuthContext";
import { useNotifications, NOTIFICATION_TYPES } from "./NotificationContext";
import { queryKeys } from "../../lib/queryKeys";
import { useSocket } from "../socket/SocketContext";
import { useChatReconnectSync } from "../chats/hooks/useChatReconnectSync";
import { upsertMessageInCache } from "../chats/lib/chatCacheSync";
import { getActiveChatConversation } from "../chats/lib/activeChatConversation";
import { bumpConversationOnIncoming } from "../chats/lib/chatUnreadCache";
import { isEncryptedChatContent } from "../chats/crypto/chatEncryption";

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
  // This global bridge has no decryption context for an arbitrary sender's
  // conversation (only the open ChatRoomScreen holds that key pair) — never
  // surface the raw `NQENC1:...` ciphertext blob in a toast.
  if (content && !isEncryptedChatContent(content)) {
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
  const { socket, isConnected } = useSocket();
  const { user } = useAuth();
  const { pushLocalToast } = useNotifications();
  const queryClient = useQueryClient();
  const currentUserId = String(user?._id ?? "");
  const recentIdsRef = useRef<Map<string, number>>(new Map());
  const invalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useChatReconnectSync(isConnected, !!currentUserId);

  useEffect(
    () => () => {
      if (invalidateTimerRef.current) clearTimeout(invalidateTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (!socket || !currentUserId) return;

    const onMessage = (msg: Record<string, unknown>) => {
      const conversationId = String(msg.conversationId ?? "");
      const messageId = String(msg._id ?? msg.clientMessageId ?? "");
      const senderId = resolveSenderId(msg);
      if (!conversationId || !senderId || senderId === currentUserId) return;

      // Patch the badge/preview in place immediately — the socket event is
      // the source of truth here, not the 25s conversations poll. We still
      // invalidate below so a full refetch reconciles anything the patch
      // couldn't express (e.g. a conversation this cache page hadn't seen).
      // Only suppress the in-app toast when this conversation is *actually*
      // on screen right now. `activeChatConversation` is set for the
      // lifetime of the focused ChatRoomScreen, which survives backgrounding
      // — without the AppState check, a backgrounded app with a stale
      // "active" conversation would swallow the socket-side notification
      // and the user would never learn a message arrived.
      const onScreen =
        AppState.currentState === "active" &&
        getActiveChatConversation() === conversationId;
      bumpConversationOnIncoming(queryClient, {
        conversationId,
        senderId,
        lastMessage: messagePreview(msg),
        createdAt: String(msg.createdAt ?? ""),
        // The open thread marks it read immediately; counting it first made the unread
        // badge (and app icon) blip +1 until the next refetch corrected it.
        countUnread: !onScreen,
      });
      // Patch the loaded thread directly; refetch the inbox only once per burst, as reconciliation.
      if (msg._id) upsertMessageInCache(queryClient, conversationId, msg as any);
      if (invalidateTimerRef.current) clearTimeout(invalidateTimerRef.current);
      invalidateTimerRef.current = setTimeout(() => {
        invalidateTimerRef.current = null;
        void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      }, 1500);

      if (onScreen) return;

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
