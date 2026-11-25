import { Platform } from "react-native";

/**
 * App Store Guideline 3.1.1: digital subscriptions (Locker storage plans) must
 * use Apple In-App Purchase on iOS. We don't ship IAP, so on iOS the app never
 * sells, prices, or links to a plan purchase — it only shows current usage.
 * Lessons (1:1 human coaching) stay on Stripe under 3.1.3(d).
 *
 * Android keeps the Stripe checkout. Function (not const) so tests can mock
 * `Platform.OS` per case.
 */
export function canPurchaseLockerPlans(): boolean {
  return Platform.OS !== "ios";
}
