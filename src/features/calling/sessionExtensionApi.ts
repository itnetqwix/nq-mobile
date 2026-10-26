import type { AxiosRequestConfig } from "axios";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import {
  idempotencyHeaders,
  newIdempotencyKey,
  stableIdempotencyKey,
} from "../../lib/idempotency";

import type { PricingQuote } from "../payments/pricingTypes";

export type ExtensionAvailabilityCode =
  | "ok"
  | "coach_outside_hours"
  | "slot_ends_soon"
  | "next_booking_conflict"
  | "invalid_minutes"
  | "limit_reached";

export type ExtensionQuote = {
  allowed: boolean;
  reason?: string;
  code?: ExtensionAvailabilityCode;
  amount: number;
  minutes: number;
  newEndTimeUtc?: string;
  remainingSeconds?: number | null;
  maxMinutes?: number;
  allowedDurations?: number[];
  slotEndsAt?: string | null;
  minutesUntilSlotEnd?: number | null;
  pricingQuote?: PricingQuote | null;
  trainerNetCents?: number;
  chargeTotalCents?: number;
  sessionSubtotalCents?: number;
  quoteId?: string | null;
  appliedDiscountSource?: "plan" | "promo" | "none";
  promoCode?: string | null;
};

export type ExtensionOptions = {
  allowed: boolean;
  reason?: string | null;
  code?: ExtensionAvailabilityCode;
  allowedDurations: number[];
  maxMinutes: number;
  slotEndsAt?: string | null;
  minutesUntilSlotEnd?: number | null;
  promptSeconds?: number;
  paymentWindowSeconds?: number;
  trainerRespondSeconds?: number;
};

/** Snapshot of the in-flight extension request shared between trainer and trainee. */
export type ExtensionRequestSnapshot = {
  requestId: string;
  status: "pending" | "accepted" | "rejected" | "paid" | "cancelled" | "expired";
  minutes: number;
  amount: number;
  trainerNetCents?: number;
  chargeTotalCents?: number;
  sessionSubtotalCents?: number;
  quoteId?: string | null;
  requestedAt: string;
  expiresAt: string | null;
  requestedBy: string;
};

const IDEMPOTENCY_RETRY_MS = 500;
const IDEMPOTENCY_MAX_ATTEMPTS = 3;

function isIdempotencyConflict(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const msg = String(
    (err as { response?: { data?: { error?: string; message?: string } } })?.response
      ?.data?.error ??
      (err as { response?: { data?: { message?: string } } })?.response?.data
        ?.message ??
      ""
  ).toLowerCase();
  return (
    status === 409 &&
    (msg.includes("processing") ||
      msg.includes("idempotency") ||
      msg.includes("confirmation already"))
  );
}

async function postWithIdempotencyRetry<T>(
  url: string,
  data: unknown,
  config: AxiosRequestConfig
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < IDEMPOTENCY_MAX_ATTEMPTS; attempt++) {
    try {
      const res = await apiClient.post(url, data, config);
      return ((res.data as { data?: T })?.data ?? res.data) as T;
    } catch (e) {
      lastErr = e;
      if (!isIdempotencyConflict(e) || attempt === IDEMPOTENCY_MAX_ATTEMPTS - 1) {
        throw e;
      }
      await new Promise((r) =>
        setTimeout(r, IDEMPOTENCY_RETRY_MS * (attempt + 1))
      );
    }
  }
  throw lastErr;
}

export async function fetchSessionExtensionQuote(
  sessionId: string,
  minutes: number,
  promoCode?: string,
  paymentMethodHint?: string
): Promise<ExtensionQuote> {
  const res = await apiClient.get(API_ROUTES.trainee.sessionExtensionQuote, {
    params: {
      sessionId,
      minutes,
      ...(promoCode?.trim() ? { promoCode: promoCode.trim() } : {}),
      ...(paymentMethodHint ? { paymentMethodHint } : {}),
    },
  });
  const data = (res.data as { data?: ExtensionQuote })?.data ?? res.data;
  return data as ExtensionQuote;
}

/** Server-driven duration chips (weekly slot boundary + conflict checks). */
export async function fetchSessionExtensionOptions(
  sessionId: string
): Promise<ExtensionOptions> {
  const res = await apiClient.get(API_ROUTES.trainee.sessionExtensionOptions, {
    params: { sessionId },
  });
  const data = (res.data as { data?: ExtensionOptions })?.data ?? res.data;
  return data as ExtensionOptions;
}

/**
 * Trainee asks the trainer to extend. Lesson timer keeps running until the
 * trainer accepts. Broadcasts `SESSION_EXTENSION_REQUESTED`.
 */
export async function requestSessionExtension(payload: {
  sessionId: string;
  minutes: number;
}): Promise<{
  request?: ExtensionRequestSnapshot;
  allowed?: boolean;
  reason?: string;
}> {
  return postWithIdempotencyRetry(
    API_ROUTES.trainee.sessionExtensionRequest,
    payload,
    {
      // Random per call: the server caches every response (4xx too) for 24h per key, so a
      // stable key replayed a rejected/expired request after the trainee asked again.
      // Retries inside postWithIdempotencyRetry reuse this one key.
      headers: idempotencyHeaders(newIdempotencyKey("ext-req")),
    }
  );
}

/**
 * Trainer accepts or rejects the trainee's pending request. On reject the
 * timer was never paused (pending phase). On accept the server pauses for
 * the 60s payment window.
 */
export async function respondToExtensionRequest(payload: {
  sessionId: string;
  requestId: string;
  decision: "accept" | "reject";
}): Promise<{ request: ExtensionRequestSnapshot }> {
  return postWithIdempotencyRetry(
    API_ROUTES.trainer.sessionExtensionRespond,
    payload,
    {
      headers: idempotencyHeaders(
        stableIdempotencyKey(
          "ext-respond",
          payload.sessionId,
          payload.requestId,
          payload.decision
        )
      ),
    }
  );
}

/** Trainee aborts a pending/accepted request (e.g. payment sheet dismissed). */
export async function cancelExtensionRequest(payload: {
  sessionId: string;
  requestId: string;
  reason?: string;
}): Promise<{ request: ExtensionRequestSnapshot }> {
  return postWithIdempotencyRetry(
    API_ROUTES.trainee.sessionExtensionCancel,
    payload,
    {
      headers: idempotencyHeaders(
        stableIdempotencyKey(
          "ext-cancel",
          payload.sessionId,
          payload.requestId
        )
      ),
    }
  );
}

export async function createSessionExtensionPaymentIntent(payload: {
  sessionId: string;
  minutes: number;
  requestId: string;
  customer?: string;
  couponCode?: string;
  quoteId?: string;
  billingAddress?: { country: string; state?: string; postal_code?: string; city?: string; line1?: string };
  wallet_amount?: number;
}): Promise<{
  skip?: boolean;
  already_paid?: boolean;
  client_secret?: string;
  id?: string;
  amount?: number;
}> {
  // Include what changes the PI (coupon, wallet split) so a retry with different inputs
  // is not answered with the first call's cached PaymentIntent.
  const piVariant = `${payload.couponCode?.trim() || "-"}-${payload.wallet_amount ?? 0}`;
  const idemKey = payload.requestId
    ? stableIdempotencyKey("ext-pi", payload.sessionId, payload.requestId, piVariant)
    : stableIdempotencyKey("ext-pi", payload.sessionId, payload.minutes, piVariant);
  return postWithIdempotencyRetry(
    API_ROUTES.trainee.sessionExtensionPaymentIntent,
    payload,
    { headers: idempotencyHeaders(idemKey) }
  );
}

export async function confirmSessionExtension(payload: {
  sessionId: string;
  minutes: number;
  requestId: string;
  payment_intent_id?: string | null;
  payment_method?: "wallet" | "card" | "mixed";
  wallet_amount?: number;
  pin_session_token?: string | null;
  quoteId?: string;
  couponCode?: string;
}): Promise<unknown> {
  const idemKey =
    payload.payment_method === "mixed" && payload.payment_intent_id
      ? stableIdempotencyKey(
          "ext-confirm-mixed",
          payload.sessionId,
          payload.payment_intent_id
        )
      : payload.payment_intent_id
    ? stableIdempotencyKey(
        "ext-confirm",
        payload.sessionId,
        payload.payment_intent_id
      )
    : payload.requestId
      ? stableIdempotencyKey(
          "ext-confirm",
          payload.sessionId,
          payload.requestId,
          // A new PIN session after a wrong-PIN 4xx must not replay the cached failure.
          payload.pin_session_token?.slice(-12) ?? "nopin"
        )
      : stableIdempotencyKey(
          "ext-confirm",
          payload.sessionId,
          payload.minutes
        );
  return postWithIdempotencyRetry(
    API_ROUTES.trainee.sessionExtensionConfirm,
    {
      ...payload,
      quote_id: payload.quoteId,
      wallet_amount: payload.wallet_amount,
    },
    { headers: idempotencyHeaders(idemKey) }
  );
}
