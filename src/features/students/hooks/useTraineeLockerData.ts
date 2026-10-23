import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { unwrapApiData } from "../../../lib/http/unwrapApiData";

export type TraineeLockerAccess = {
  isFriend?: boolean;
  canViewClips?: boolean;
  canViewGamePlans?: boolean;
  canUpload?: boolean;
  hasSessionGrant?: boolean;
  sessionGrantRole?: "expert" | "enthusiast" | null;
  clipsMessage?: string;
  uploadMessage?: string;
  gamePlansMessage?: string;
};

export function useTraineeLockerData(traineeId: string | null) {
  const [clips, setClips] = useState<any[]>([]);
  const [gamePlans, setGamePlans] = useState<any[]>([]);
  const [access, setAccess] = useState<TraineeLockerAccess | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (silent = false) => {
    if (!traineeId) {
      setClips([]);
      setGamePlans([]);
      setAccess(null);
      return;
    }

    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const summary = unwrapApiData<any>(
        await apiClient.get(API_ROUTES.user.friendContent(traineeId))
      );

      if (!summary) {
        setClips([]);
        setGamePlans([]);
        setAccess(null);
        return;
      }

      setAccess(summary.access ?? null);

      const promises: Promise<any>[] = [];
      if (summary.access?.canViewClips) {
        promises.push(apiClient.get(API_ROUTES.user.friendClips(traineeId)));
      } else {
        promises.push(Promise.resolve({ data: [] }));
      }

      if (summary.access?.canViewGamePlans !== false) {
        promises.push(apiClient.get(API_ROUTES.user.friendGamePlans(traineeId)));
      } else {
        promises.push(Promise.resolve({ data: [] }));
      }

      const [clipsRes, plansRes] = await Promise.all(promises);
      setClips(unwrapApiData<any[]>(clipsRes) ?? []);
      setGamePlans(unwrapApiData<any[]>(plansRes) ?? []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load enthusiast content"));
      setClips([]);
      setGamePlans([]);
      setAccess(null);
    } finally {
      setIsLoading(false);
    }
  }, [traineeId]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  return {
    clips,
    gamePlans,
    access,
    isLoading,
    error,
    refreshAll: () => fetchAll(true),
  };
}
