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
  if (Platform.OS !== "ios") return true;
  // Opt-in for TestFlight / dev builds only. Leave unset for App Store builds until
  // Apple IAP (or an approved external-purchase entitlement) is in place.
  return String(process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE ?? "").trim().toLowerCase() === "true";
}

/**
 * Which billing rail sells Locker plans on this device. Today only Stripe exists, so this is
 * `stripe` wherever `canPurchaseLockerPlans()` is true and `none` otherwise. It is the single
 * seam for Google Play Billing / Apple IAP: adding a provider means returning it here and
 * handling it in the checkout flow, not rewriting plan logic.
 * See nq-backend-main/docs/STORE_BILLING_COMPLIANCE.md.
 */
export type PurchaseProvider = "stripe" | "none";

export function purchaseProvider(): PurchaseProvider {
  return canPurchaseLockerPlans() ? "stripe" : "none";
}
