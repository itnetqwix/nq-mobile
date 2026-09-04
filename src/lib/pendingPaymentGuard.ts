/**
 * Tracks a payment that has been handed to Stripe's PaymentSheet but not yet
 * confirmed with our backend (booking/subscription created). If the app is
 * killed mid-3DS-challenge, the entry survives; PendingPaymentResumeBridge
 * checks it at next launch so the charge isn't silently orphaned client-side.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export type PendingPaymentKind = "instant" | "scheduled" | "storage";

const KEY_PREFIX = "@netqwix/pending_payment/";
const STALE_MS = 2 * 60 * 1000; // ignore entries younger than this — flow may still be in progress
const TTL_MS = 30 * 60 * 1000;

export async function stashPendingPayment(kind: PendingPaymentKind): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + kind, String(Date.now()));
  } catch {
    /* best effort */
  }
}

export async function clearPendingPayment(kind: PendingPaymentKind): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + kind);
  } catch {
    /* best effort */
  }
}

const KINDS: PendingPaymentKind[] = ["instant", "scheduled", "storage"];

/** Returns kinds with a stale, unresolved pending payment and clears them. */
export async function takeStalePendingPayments(): Promise<PendingPaymentKind[]> {
  const now = Date.now();
  const stale: PendingPaymentKind[] = [];
  for (const kind of KINDS) {
    try {
      const raw = await AsyncStorage.getItem(KEY_PREFIX + kind);
      if (!raw) continue;
      const createdAt = Number(raw) || 0;
      const age = now - createdAt;
      if (age > TTL_MS) {
        await AsyncStorage.removeItem(KEY_PREFIX + kind);
        continue;
      }
      if (age > STALE_MS) {
        stale.push(kind);
        await AsyncStorage.removeItem(KEY_PREFIX + kind);
      }
    } catch {
      /* ignore */
    }
  }
  return stale;
}
