import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { takeStalePendingPayments, type PendingPaymentKind } from "../../lib/pendingPaymentGuard";

const LABELS: Record<PendingPaymentKind, string> = {
  instant: "an instant lesson booking",
  scheduled: "a scheduled lesson booking",
  storage: "a storage plan purchase",
};

/**
 * One-shot check at app start: if the app was killed mid-payment (e.g. during a
 * 3DS challenge or right after a charge, before the booking/subscription was
 * confirmed with our backend), warn the user instead of leaving it silent.
 */
export function PendingPaymentResumeBridge() {
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void (async () => {
      const stale = await takeStalePendingPayments();
      if (stale.length === 0) return;
      const what = stale.map((kind) => LABELS[kind]).join(" and ");
      Alert.alert(
        "Check your recent payment",
        `A payment for ${what} may not have finished last time you used the app. If your card was charged but you don't see it reflected, please check your booking history or contact support.`
      );
    })();
  }, []);

  return null;
}
