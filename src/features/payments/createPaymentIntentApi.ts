import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { idempotencyHeaders } from "../../lib/idempotency";

/**
 * POST /transaction/create-payment-intent. Returns the raw axios response so the caller keeps using
 * `parseCreatePaymentIntentResponse`. `idempotencyKey` must be stable for a given booking attempt.
 */
export function createPaymentIntent(body: Record<string, unknown>, idempotencyKey: string) {
  return apiClient.post(API_ROUTES.transaction.createPaymentIntent, body, {
    headers: idempotencyHeaders(idempotencyKey),
  });
}
