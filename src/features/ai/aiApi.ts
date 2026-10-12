import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";

/** AI bio suggestion for the signed-in user's profile. */
export async function fetchEnhancedBio(): Promise<any> {
  const res = await apiClient.get(API_ROUTES.ai.enhanceProfile);
  return res.data?.result;
}

/** Fire-and-forget auto-tagging for an uploaded clip. */
export function requestClipTagging(clipId: string | number): void {
  apiClient.post(API_ROUTES.ai.tagClip(String(clipId))).catch(() => {});
}

/** Raw response so the caller keeps parsing the assistant envelope itself. */
export async function sendAssistantMessages(messages: unknown[]) {
  return apiClient.post(API_ROUTES.ai.chatAssistant, { messages });
}

export async function fetchLessonSummary(sessionId: string): Promise<any> {
  const res = await apiClient.get(API_ROUTES.ai.lessonSummary(sessionId));
  return res.data?.result || null;
}
