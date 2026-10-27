import { useQuery } from "@tanstack/react-query";
import { AppState } from "react-native";
import { useEffect } from "react";
import { useAuth } from "../../auth/context/AuthContext";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchPointsFeatures, type PointsFeatures } from "../api/pointsApi";

/** Everything off — what we render while loading or if the lookup fails (never hides data already fetched). */
const OFF: PointsFeatures = {
  master: false,
  earn: { lessons: false, reviews: false, gamePlan: false, referral: false },
  redeem: false,
  hub: false,
  homeChip: false,
  earnedFeedback: false,
  milestones: false,
  expiry: false,
  offMessage: "",
  configVersion: 0,
};

/**
 * Server-evaluated points toggles for the signed-in user on mobile (admin → Points → Features).
 * Keyed by user id so a second account on the device never sees the first account's answers.
 * Fails closed: new UI stays hidden until the server says it is on.
 */
export function usePointsFeatures(): PointsFeatures & { ready: boolean } {
  const { user, status } = useAuth();
  const userId = String((user as { _id?: unknown } | null)?._id ?? "");
  const query = useQuery({
    queryKey: queryKeys.points.features(userId),
    queryFn: fetchPointsFeatures,
    enabled: status === "signedIn" && !!userId,
    staleTime: 60_000,
  });

  // Pick up admin changes promptly when the app returns to the foreground.
  const { refetch } = query;
  useEffect(() => {
    if (status !== "signedIn") return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refetch();
    });
    return () => sub.remove();
  }, [status, refetch]);

  return { ...(query.data ?? OFF), ready: query.data != null };
}
