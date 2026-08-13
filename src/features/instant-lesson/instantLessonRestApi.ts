import type { AxiosResponse } from "axios";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { idempotencyHeaders, stableIdempotencyKey } from "../../lib/idempotency";

export type InstantLessonAcceptResult = {
  acceptedAt: string;
  joinDeadlineAt: string;
  phase: string;
};

function parseAcceptPayload(raw: unknown): InstantLessonAcceptResult | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const nested = row.data ?? row.result;
  const body =
    row.acceptedAt && row.joinDeadlineAt
      ? row
      : nested && typeof nested === "object"
        ? (nested as Record<string, unknown>)
        : row;
  const acceptedAt = String(body.acceptedAt ?? "");
  const joinDeadlineAt = String(body.joinDeadlineAt ?? "");
  if (!acceptedAt || !joinDeadlineAt) return null;
  return {
    acceptedAt,
    joinDeadlineAt,
    phase: String(body.phase ?? "pending_join"),
  };
}

export function parseInstantAcceptHttpResponse(
  res: AxiosResponse<unknown>
): InstantLessonAcceptResult {
  const parsed = parseAcceptPayload(res.data);
  if (!parsed) {
    throw new Error("invalid_accept_response");
  }
  return parsed;
}

export async function acceptInstantLessonRest(payload: {
  lessonId: string;
  traineeId: string;
}): Promise<InstantLessonAcceptResult> {
  const res = await apiClient.post(
    API_ROUTES.trainer.instantLessonAccept,
    payload,
    {
      headers: idempotencyHeaders(
        stableIdempotencyKey("instant-accept", payload.lessonId)
      ),
    }
  );
  return parseInstantAcceptHttpResponse(res);
}

export async function declineInstantLessonRest(payload: {
  lessonId: string;
  traineeId: string;
}): Promise<void> {
  await apiClient.post(API_ROUTES.trainer.instantLessonDecline, payload, {
    headers: idempotencyHeaders(
      stableIdempotencyKey("instant-decline", payload.lessonId)
    ),
  });
}
