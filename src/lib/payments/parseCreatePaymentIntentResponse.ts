import { unwrapApiData } from "../http/unwrapApiData";

export type CreatePaymentIntentPayload = {
  skip?: boolean;
  client_secret?: string;
  id?: string;
  quoteId?: string;
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function readClientSecret(obj: Record<string, unknown>): string | null {
  const a = typeof obj.client_secret === "string" ? obj.client_secret.trim() : "";
  if (a) return a;
  const b = typeof obj.clientSecret === "string" ? obj.clientSecret.trim() : "";
  return b || null;
}

/**
 * Normalize create-payment-intent API responses (handles nested envelopes + skip).
 * Backend uses ResponseBuilder.`result`; older double-wrap paths nest again under `.result`.
 */
export function parseCreatePaymentIntentResponse(res: unknown): CreatePaymentIntentPayload {
  const first = asRecord(unwrapApiData(res));
  if (!first) {
    throw new Error("Invalid payment response from server.");
  }
  let cur: Record<string, unknown> = first;

  // Peel axios / ResponseBuilder layers until skip or client_secret appears.
  for (let i = 0; i < 5; i++) {
    if (cur.skip === true) {
      return { skip: true };
    }
    const secret = readClientSecret(cur);
    if (secret) {
      return {
        skip: false,
        client_secret: secret,
        id: typeof cur.id === "string" ? cur.id : undefined,
      };
    }
    const next: Record<string, unknown> | null = asRecord(cur.result) ?? asRecord(cur.data);
    if (!next) break;
    cur = next;
  }

  const serverMsg =
    (typeof cur.error === "string" && cur.error) ||
    (typeof cur.message === "string" && cur.message) ||
    (typeof cur.msg === "string" && cur.msg) ||
    null;
  // Don't surface success copy ("Payment step ready.") as a failure reason.
  const looksLikeSuccessCopy =
    typeof serverMsg === "string" && /payment step ready/i.test(serverMsg);
  throw new Error(
    looksLikeSuccessCopy
      ? "Payment could not be started. Please try again."
      : serverMsg || "Payment could not be started. Please try again."
  );
}

/** Map mobile booking wizard types to backend payment intent kinds. */
export function resolvePaymentIntentBookingType(
  bookingType: "instant" | "scheduled" | "session_booking" | "session_extension"
): string {
  if (bookingType === "scheduled") return "session_booking";
  return bookingType;
}
