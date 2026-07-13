import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "../../../lib/queryKeys";
import { fetchMeetingSession, fetchScheduledMeetings } from "../../home/api/homeApi";
import { fetchSessionJoinReadiness } from "../sessionLiveApi";
import { mergeSessionClips } from "../clipSyncUtils";

export type SessionRow = Record<string, any>;

/** Look up the booking record across the React Query caches we already
 *  populate in UpcomingSessionsScreen / HomeScreen. Falls back to a fresh
 *  upcoming+confirmed pull when the user landed here cold. */
export function useSessionLookup(lessonId: string) {
  const queryClient = useQueryClient();
  const cached = useMemo<SessionRow | null>(() => {
    const caches = queryClient.getQueriesData<SessionRow[]>({
      queryKey: queryKeys.sessions.all,
    });
    for (const [, list] of caches) {
      if (!Array.isArray(list)) continue;
      const hit = list.find((s) => String(s?._id) === String(lessonId));
      if (hit) return hit;
    }
    return null;
  }, [queryClient, lessonId]);

  /** Always fetch the booking row with populated `trainee_clips` — list cache often
   *  only has id arrays and previously blocked preload after a failed first pass. */
  const { data: fetched, isLoading } = useQuery<SessionRow | null>({
    queryKey: queryKeys.sessions.lookup(lessonId),
    enabled: !!lessonId,
    queryFn: async () => {
      const direct = await fetchMeetingSession(lessonId);
      if (direct) return direct;
      const [upcoming, confirmed] = await Promise.all([
        fetchScheduledMeetings("upcoming").catch(() => []),
        fetchScheduledMeetings("confirmed").catch(() => []),
      ]);
      return (
        [...upcoming, ...confirmed].find(
          (s) => String(s?._id) === String(lessonId)
        ) ?? null
      );
    },
    staleTime: 30_000,
  });

  const { data: joinReadiness } = useQuery({
    queryKey: queryKeys.sessions.joinReadiness(lessonId),
    enabled: !!lessonId,
    queryFn: () => fetchSessionJoinReadiness(lessonId),
    staleTime: 60_000,
  });

  const session = useMemo<SessionRow | null>(() => {
    if (!cached && !fetched) return null;
    const merged: SessionRow = { ...(cached ?? {}), ...(fetched ?? {}) };
    const populated = fetched?.trainee_clips ?? cached?.trainee_clips;
    if (Array.isArray(populated) && populated.length > 0) {
      merged.trainee_clips = populated;
    }
    const clips = mergeSessionClips(merged, joinReadiness?.clips);
    if (clips.length > 0) {
      merged.trainee_clips = clips;
    }
    return merged;
  }, [cached, fetched, joinReadiness?.clips]);

  return { session, isLoading: isLoading && !session };
}
