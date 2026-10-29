import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchCmsManifest } from "../api/cmsApi";
import { useActiveCallLesson } from "../../calling/callRejoinStore";

const POLL_MS = 60_000;

/**
 * Polls CMS manifest and invalidates home bundle + legal/blogs when
 * `content_version` changes — OTA-style updates without app store releases.
 */
export function useCmsLiveRefresh(enabled = true) {
  const queryClient = useQueryClient();
  const liveLessonActive = !!useActiveCallLesson();
  const lastVersion = useRef<number | null>(null);

  const { data: manifest } = useQuery({
    queryKey: queryKeys.content.cmsManifest,
    queryFn: fetchCmsManifest,
    enabled: enabled && !liveLessonActive,
    staleTime: 30_000,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!manifest?.content_version) return;
    const v = manifest.content_version;
    if (lastVersion.current != null && lastVersion.current !== v) {
      // Skip the manifest itself: refetching it returns the version we just
      // saw, and a drifting version would otherwise feed back into this effect.
      void queryClient.refetchQueries({
        queryKey: queryKeys.content.all,
        type: "active",
        predicate: (q) => q.queryKey[1] !== "cmsManifest",
      });
    }
    lastVersion.current = v;
  }, [manifest?.content_version, queryClient]);
}
