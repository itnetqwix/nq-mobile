import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { unwrapApiData } from "../../lib/http/unwrapApiData";
import { queryKeys } from "../../lib/queryKeys";
import { FLAGS, useFeatureFlag } from "../../lib/featureFlags";

export type LessonPackageOffer = {
  _id: string;
  trainer_id: string;
  lessons: number;
  duration_minutes: number;
  discount_pct: number;
  pricing: {
    fullLessonMinor: number;
    perLessonMinor: number;
    totalMinor: number;
    savingsMinor: number;
  } | null;
};

export type PackageCredit = {
  _id: string;
  lessons_total: number;
  lessons_remaining: number;
  duration_minutes: number;
  price_per_lesson_minor: number;
  status: "active" | "exhausted" | "refunded";
};

export async function fetchTrainerPackageOffers(trainerId: string): Promise<LessonPackageOffer[]> {
  const res = await apiClient.get(API_ROUTES.packages.trainerOffers(trainerId));
  return unwrapApiData<LessonPackageOffer[]>(res) ?? [];
}

export async function fetchPackageCredits(trainerId: string): Promise<PackageCredit[]> {
  const res = await apiClient.get(API_ROUTES.packages.credits, { params: { trainerId } });
  return unwrapApiData<PackageCredit[]>(res) ?? [];
}

export async function purchasePackage(packageId: string, pinSessionToken: string) {
  const res = await apiClient.post(API_ROUTES.packages.purchase(packageId), {
    pin_session_token: pinSessionToken,
  });
  return unwrapApiData<PackageCredit>(res);
}

/** Active credit with this coach covering `durationMinutes`, or null. */
export function usePackageCreditFor(trainerId: string | undefined, durationMinutes: number, enabled = true) {
  const packagesOn = useFeatureFlag(FLAGS.lessonPackages);
  const q = useQuery({
    queryKey: queryKeys.packages.credits(trainerId ?? ""),
    queryFn: () => fetchPackageCredits(trainerId!),
    enabled: packagesOn && enabled && !!trainerId,
    staleTime: 30_000,
  });
  return (
    q.data?.find(
      (c) => c.status === "active" && c.lessons_remaining > 0 && c.duration_minutes === durationMinutes
    ) ?? null
  );
}
