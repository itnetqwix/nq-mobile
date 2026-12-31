/**
 * App Store Guideline 3.1.1 / Google Play Payments: digital subscriptions
 * (Locker storage plans) must use store billing (Apple IAP / Play Billing).
 * We don't ship those rails yet, so mobile store builds never sell or price a
 * locker plan in-app, and iOS never links to a purchase: it only shows current
 * usage. Android is the exception for renewal: it hands off to the signed-in web
 * renew/billing page through `canHandOffPlanToWeb` (owner decision 2026-12-28).
 * Lessons (1:1 human coaching) stay on Stripe under person-to-person / real-world
 * services exceptions.
 *
 * Opt-in for TestFlight / internal experiments only via
 * EXPO_PUBLIC_LOCKER_PLAN_PURCHASE=true (legacy: EXPO_PUBLIC_IOS_PLAN_PURCHASE).
 * Leave unset for App Store / Play production builds until store billing exists.
 *
 * Function (not const) so tests can mock Platform if needed.
 */
export function canPurchaseLockerPlans(): boolean {
  const flag = String(
    process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE ??
      process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE ??
      ""
  )
    .trim()
    .toLowerCase();
  return flag === "true" || flag === "1" || flag === "yes";
}

/**
 * Which billing rail sells Locker plans on this device. Today only Stripe exists
 * as an experimental path (env opt-in), so this is `stripe` wherever
 * `canPurchaseLockerPlans()` is true and `none` otherwise. It is the single seam
 * for Google Play Billing / Apple IAP: adding a provider means returning it here
 * and handling it in the checkout flow, not rewriting plan logic.
 * See nq-backend-main/docs/compliance-and-legal/STORE_BILLING_COMPLIANCE.md.
 */
export type PurchaseProvider = "stripe" | "none";

export function purchaseProvider(): PurchaseProvider {
  return canPurchaseLockerPlans() ? "stripe" : "none";
}

/**
 * May this device open the signed-in web billing page (`POST /user/storage/web-handoff`)?
 * Android keeps the link (owner decision 2026-12-28). iOS never gets a link, price or buy
 * button until legal approves (Apple 3.1.1), whatever the purchase env flag says; the server
 * refuses iOS clients too. Takes the OS so it stays pure and testable.
 */
export function canHandOffPlanToWeb(platformOs: string | null | undefined): boolean {
  return platformOs === "android";
}

/**
 * May copy suggest a bigger plan or more storage? Only where the app can sell one or open the web
 * page for it. False on iOS store builds: there the text states the fact and nothing else.
 */
export function canMentionPlanUpgrade(platformOs: string | null | undefined): boolean {
  return canPurchaseLockerPlans() || canHandOffPlanToWeb(platformOs);
}

/**
 * Server-driven banners, offers and tips carry arbitrary links. On store builds
 * that cannot sell Locker plans, never open a web link to plans, pricing or
 * checkout (Guideline 3.1.1 steering). Everything else still opens normally.
 */
export function isSteeringToWebPurchase(url: string | null | undefined): boolean {
  if (canPurchaseLockerPlans() || !url) return false;
  try {
    const u = new URL(url);
    if (!/(^|\.)netqwix\.com$/i.test(u.hostname)) return false;
    return /\/(plans?|pricing|checkout|upgrade|subscribe|subscription|billing|storage)(\/|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}
