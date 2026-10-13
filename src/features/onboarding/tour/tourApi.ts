import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import type { TourId } from "./tourSteps";

/** POST /user/onboarding-tour — records completion/skip per user (shared with web). */
export async function postOnboardingTour(
  tourId: TourId,
  version: number,
  action: "complete" | "skip"
): Promise<void> {
  await apiClient.post(API_ROUTES.user.onboardingTour, { tourId, version, action });
}
