/**
 * Blocking, the same everywhere: one cached list of who *I* blocked, and the
 * two confirm dialogs. Being blocked by someone else is never surfaced.
 */
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { Alert } from "react-native";
import { queryKeys } from "../../lib/queryKeys";
import { useAuth } from "../auth/context/AuthContext";
import {
  blockUserById,
  fetchBlockedUsers,
  reportUserById,
  unblockUserById,
} from "../settings/api/privacyApi";

export const BLOCKED_USERS_KEY = ["settings", "blockedUsers"] as const;

type T = (key: string, opts?: Record<string, unknown>) => string;

export function useIsBlocked(userId: string | undefined): boolean {
  const { data } = useQuery({
    queryKey: BLOCKED_USERS_KEY,
    queryFn: fetchBlockedUsers,
    staleTime: 30_000,
    enabled: !!userId,
  });
  return !!userId && !!data?.some((u) => String(u._id) === String(userId));
}

/** Ids I have blocked, for hiding people from lists. Empty until the list loads. */
export function useBlockedIdSet(): Set<string> {
  const { status } = useAuth();
  const { data } = useQuery({
    queryKey: BLOCKED_USERS_KEY,
    queryFn: fetchBlockedUsers,
    staleTime: 30_000,
    enabled: status === "signedIn",
  });
  return useMemo(() => new Set((data ?? []).map((u) => String(u._id))), [data]);
}

export function refreshBlockState(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: BLOCKED_USERS_KEY });
  void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
  void queryClient.invalidateQueries({ queryKey: queryKeys.friends.list });
}

function failed(t: T, e: any, key: string) {
  Alert.alert(t("common.error"), e?.response?.data?.error ?? t(key));
}

/** "Block X?" with the one-tap report alongside. The chat stays open afterwards. */
export function confirmBlock(
  t: T,
  queryClient: QueryClient,
  target: { userId: string; name: string }
): void {
  const run = async (report: boolean) => {
    try {
      await blockUserById(target.userId);
    } catch (e) {
      failed(t, e, "chats.room.alerts.blockFailedBody");
      return;
    }
    // Show the blocked state at once; the refetch below fills in the full row.
    queryClient.setQueryData<{ _id: string }[]>(BLOCKED_USERS_KEY, (rows) => [
      ...(rows ?? []),
      { _id: target.userId },
    ]);
    refreshBlockState(queryClient);
    if (report) {
      try {
        await reportUserById(target.userId, "Reported while blocking");
      } catch (e) {
        failed(t, e, "chats.room.alerts.reportFailedBody");
      }
    }
  };

  Alert.alert(
    t("chats.room.blocked.confirmTitle", { name: target.name }),
    t("chats.room.blocked.confirmBody"),
    [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("chats.room.blocked.reportAndBlock"), style: "destructive", onPress: () => void run(true) },
      { text: t("chats.room.alerts.blockAction"), style: "destructive", onPress: () => void run(false) },
    ]
  );
}

export function confirmUnblock(
  t: T,
  queryClient: QueryClient,
  target: { userId: string; name: string }
): void {
  Alert.alert(
    t("blockList.unblockConfirmTitle", { name: target.name }),
    t("chats.room.blocked.unblockBody"),
    [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("blockList.unblockConfirm"),
        onPress: () => {
          void (async () => {
            try {
              await unblockUserById(target.userId);
              queryClient.setQueryData<{ _id: string }[]>(BLOCKED_USERS_KEY, (rows) =>
                (rows ?? []).filter((u) => String(u._id) !== String(target.userId))
              );
              refreshBlockState(queryClient);
            } catch (e) {
              failed(t, e, "blockList.unblockErrorTitle");
            }
          })();
        },
      },
    ]
  );
}
