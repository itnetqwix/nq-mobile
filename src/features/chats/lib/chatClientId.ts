import * as Crypto from "expo-crypto";

/**
 * Idempotency key for an outgoing message. The server dedupes on
 * (sender, clientMessageId), so it must be unique per send; `Date.now()` was
 * not (two fast sends in one millisecond collided and one was dropped).
 * The `temp_` prefix is kept so the id also reads as "not yet confirmed".
 */
export function newClientMessageId(): string {
  let id: string;
  try {
    id = Crypto.randomUUID();
  } catch {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
  }
  return `temp_${id}`;
}
