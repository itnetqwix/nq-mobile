import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { assertAiConsent, hasAiConsent } from "./aiConsent";

/** AI bio suggestion for the signed-in user's profile. */
export async function fetchEnhancedBio(): Promise<any> {
  assertAiConsent();
  const res = await apiClient.get(API_ROUTES.ai.enhanceProfile);
  return res.data?.result;
}

/** Fire-and-forget auto-tagging for an uploaded clip. */
export function requestClipTagging(clipId: string | number): void {
  // Silent: tagging runs in the background, so never prompt for it. No consent, no request.
  if (!hasAiConsent()) return;
  apiClient.post(API_ROUTES.ai.tagClip(String(clipId))).catch(() => {});
}

/** Raw response so the caller keeps parsing the assistant envelope itself. */
export async function sendAssistantMessages(
  messages: unknown[],
  language?: string,
  extra?: { screen?: string; sessionId?: string }
) {
  assertAiConsent();
  const body: Record<string, unknown> = { messages };
  if (language) body.language = language;
  if (extra?.screen) body.screen = extra.screen;
  if (extra?.sessionId) body.sessionId = extra.sessionId;
  return apiClient.post(API_ROUTES.ai.chatAssistant, body);
}

export async function fetchLessonSummary(sessionId: string): Promise<any> {
  assertAiConsent();
  const res = await apiClient.get(API_ROUTES.ai.lessonSummary(sessionId));
  return res.data?.result || null;
}

/**
 * Speech-to-text for a recorded voice message. The server handles the audio in memory only.
 * Resolves to the transcript ("" when no speech was heard); rejects on network/server errors.
 */
export async function transcribeAudio(input: {
  uri: string;
  durationMs: number;
  /** BCP-47 UI locale, used as a language hint. */
  language?: string;
}): Promise<string> {
  assertAiConsent();
  const form = new FormData();
  // @ts-expect-error — React Native FormData accepts the { uri, name, type } shape.
  form.append("audio", { uri: input.uri, name: `zizzy_voice_${Date.now()}.m4a`, type: "audio/mp4" });
  form.append("durationMs", String(Math.round(input.durationMs)));
  if (input.language) form.append("language", input.language);

  const res = await apiClient.post(API_ROUTES.ai.transcribeInput, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 45_000,
  });
  const text: unknown =
    res.data?.result?.text ?? res.data?.result?.transcript ?? res.data?.text ?? res.data?.transcript;
  return typeof text === "string" ? text.trim() : "";
}
