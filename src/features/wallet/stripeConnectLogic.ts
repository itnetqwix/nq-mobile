export type StripeConnectStatus = {
  complete?: boolean;
  payoutReady?: boolean;
  reason?: string;
  message?: string;
};

/** Same shape as web `extractVerificationCheck` in services/api/user/user.api.ts */
export function parseStripeVerificationEnvelope(body: unknown): StripeConnectStatus {
  if (!body || typeof body !== "object") {
    return { complete: false, payoutReady: false };
  }
  const root = body as Record<string, unknown>;
  const wrapped = (root.data ?? root) as Record<string, unknown>;
  const result = (wrapped.result ?? wrapped) as Record<string, unknown>;
  const msg = String(wrapped.message ?? wrapped.msg ?? root.message ?? "");

  if (typeof result.payoutReady === "boolean") {
    const payoutReady = result.payoutReady;
    const reason = typeof result.reason === "string" ? result.reason : undefined;
    return {
      payoutReady,
      complete: payoutReady,
      reason,
      message: msg || undefined,
    };
  }

  return parseStripeConnectMessage(msg);
}

export function parseStripeConnectMessage(msg: string): StripeConnectStatus {
  const complete =
    /completed successfully/i.test(msg) && !/not completed/i.test(msg);
  return {
    complete,
    payoutReady: complete,
    message: msg,
  };
}

export function stripeConnectStatusLabel(status: StripeConnectStatus): string {
  if (status.payoutReady || status.complete) {
    return "Bank payouts are ready.";
  }
  if (status.reason === "verification_incomplete") {
    return "Stripe is still verifying your details. Try again later or finish any open items in Stripe.";
  }
  if (/stripe id not found/i.test(status.message ?? "")) {
    return "Start by tapping Connect bank account — we will create your Stripe payout profile.";
  }
  return (
    status.message ||
    (status.complete ? "Bank payouts are ready." : "Onboarding is not complete yet.")
  );
}
