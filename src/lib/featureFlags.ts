import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import { API_ROUTES } from "../config/apiRoutes";
import { useAuth } from "../features/auth/context/AuthContext";
import { queryKeys } from "./queryKeys";

/** Keep in sync with FLAGS in nq-backend-main/src/modules/featureFlags/featureFlagService.ts */
export const FLAGS = {
  lessonPackages: "lesson_packages",
  reschedule: "reschedule",
  callRecoveryLadder: "call_recovery_ladder",
  nativeRecordingV2: "native_recording_v2",
  lessonTranscription: "lesson_transcription",
  recordingAutoFrame: "recording_auto_frame",
} as const;

/** Server-evaluated flag (`GET /analytics/flags`); `false` while loading or on error so new paths fail closed. */
export function useFeatureFlag(key: string): boolean {
  const { user, accountType } = useAuth();
  const { data } = useQuery({
    queryKey: queryKeys.featureFlags(String(user?._id ?? "guest"), accountType ?? ""),
    queryFn: async () => {
      const res = await apiClient.get(API_ROUTES.analytics.flags, { _skipAuthSignOut: true });
      return (res.data?.data ?? {}) as Record<string, boolean>;
    },
    staleTime: 60_000,
  });
  return data?.[key] === true;
}
