import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import {
  parseStripeVerificationEnvelope,
  type StripeConnectStatus,
} from "./stripeConnectLogic";

export type { StripeConnectStatus };

export async function fetchStripeConnectStatus(): Promise<StripeConnectStatus> {
  const res = await apiClient.get(API_ROUTES.user.checkStripeVerification);
  return parseStripeVerificationEnvelope(res.data);
}

export async function createStripeConnectOnboardingUrl(
  stripeAccountId?: string
): Promise<string> {
  const res = await apiClient.put(API_ROUTES.user.stripeAccountVerification, {
    ...(stripeAccountId ? { stripe_account_id: stripeAccountId } : {}),
  });
  const parsed = parseStripeVerificationEnvelope(res.data);
  const root = res.data as Record<string, unknown>;
  const layer = (root?.data ?? root) as Record<string, unknown>;
  const result = (layer?.result ?? layer) as Record<string, unknown>;
  const url = String(result?.url ?? "");
  if (url) return url;
  const err = String(layer?.error ?? layer?.message ?? parsed.message ?? "");
  throw new Error(err || "Stripe verification link was not returned.");
}

export async function registerStripeAccount(stripeAccountId: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.registerUserWithStripe, {
    stripe_account_id: stripeAccountId,
  });
}
