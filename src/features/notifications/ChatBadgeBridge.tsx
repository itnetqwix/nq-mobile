/**
 * Keeps the app icon badge count in sync with real unread chat conversations.
 *
 * Previously the badge was purely payload/OS-driven (`shouldSetBadge: true`
 * on each push) — that increments correctly on a new push but nothing ever
 * decremented it when the user actually read their messages, and it had no
 * relationship to how many conversations were actually unread.
 */
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../lib/queryKeys";
import { useAuth } from "../auth/context/AuthContext";

function totalUnreadFromConversations(conversations: unknown): number {
  if (!Array.isArray(conversations)) return 0;
  return conversations.reduce((sum: number, c: any) => sum + (Number(c?.unreadCount) || 0), 0);
}

export function ChatBadgeBridge() {
  const queryClient = useQueryClient();
  const { status } = useAuth();

  useEffect(() => {
    if (status !== "signedIn") {
      void Notifications.setBadgeCountAsync(0);
      return;
    }

    const syncBadge = () => {
      const conversations = queryClient.getQueryData(queryKeys.chats.conversations);
      const unread = totalUnreadFromConversations(conversations);
      void Notifications.setBadgeCountAsync(unread);
    };

    // Fires on every cache write to the conversations query — covers the
    // socket-driven bumps/zeroing in `chatUnreadCache.ts` as well as the
    // periodic REST refetch fallback.
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.query.queryKey.join(".") === queryKeys.chats.conversations.join(".")) {
        syncBadge();
      }
    });

    const appStateSub = AppState.addEventListener("change", (next) => {
      if (next === "active") syncBadge();
    });

    syncBadge();

    return () => {
      unsubscribe();
      appStateSub.remove();
    };
  }, [status, queryClient]);

  return null;
}
