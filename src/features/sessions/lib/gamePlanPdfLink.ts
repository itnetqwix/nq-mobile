import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { unwrapApiData } from "../../../lib/http/unwrapApiData";

export type GamePlanPdfLink = { url: string; key: string | null };

/**
 * Resolves a short-lived viewer URL for the stitched PDF. Allowed for the trainer
 * and the trainee of the session; trainees also need the plan entitlement, in
 * which case the server answers 403 and `message` explains why.
 */
export async function fetchGamePlanPdfLink(sessionId: string): Promise<GamePlanPdfLink> {
  try {
    const res = await apiClient.get(API_ROUTES.report.pdfUrl(sessionId));
    // Envelope is `{ status, data: { url, key, path } }`; unwrapApiData peels it.
    const inner = unwrapApiData<{ url?: string; key?: string }>(res);
    if (!inner?.url) throw new Error("No game plan PDF for this session.");
    return { url: inner.url, key: inner.key ?? null };
  } catch (err) {
    throw new Error(getApiErrorMessage(err, "Could not open the game plan."));
  }
}
