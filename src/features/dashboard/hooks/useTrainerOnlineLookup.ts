import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { fetchOnlineUsers } from "../../home/api/homeApi";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { queryKeys } from "../../../lib/queryKeys";

/** Soft reconcile for bookable online cards — live dots are socket-driven. */
const ONLINE_LIST_STALE_MS = 60_000;
const ONLINE_LIST_POLL_MS = 60_000;

/** Merges REST online-users list with live socket presence for trainer ids. */
export function useTrainerOnlineLookup(enabled = true) {
  const { data: onlineRaw = [] } = useQuery({
    queryKey: queryKeys.presence.bookExpertOnline,
    queryFn: fetchOnlineUsers,
    staleTime: ONLINE_LIST_STALE_MS,
    refetchInterval: enabled ? ONLINE_LIST_POLL_MS : false,
    enabled,
  });

  const { isOnline } = useOnlinePresence();

  const apiOnlineIds = useMemo(
    () => new Set(onlineRaw.map((row: { _id?: string }) => String(row._id))),
    [onlineRaw]
  );

  const isTrainerOnline = useCallback(
    (trainerId: string | undefined | null) => {
      if (!trainerId || !enabled) return false;
      return apiOnlineIds.has(String(trainerId)) || isOnline(trainerId);
    },
    [apiOnlineIds, isOnline, enabled]
  );

  return { isTrainerOnline, apiOnlineIds, onlineRaw };
}
