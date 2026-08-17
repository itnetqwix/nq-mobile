/** Wallet step-up threshold default — cents ($100). Matches backend WALLET_CONFIG. */
export const DEFAULT_WITHDRAW_STEP_UP_MINOR = 10_000;

export function withdrawRequiresPin(
  amountMinor: number,
  stepUpThresholdMinor = DEFAULT_WITHDRAW_STEP_UP_MINOR
): boolean {
  return amountMinor >= stepUpThresholdMinor;
}

export function parseWithdrawAmountDollars(raw: string): number | null {
  const dollars = parseFloat(raw);
  if (!Number.isFinite(dollars) || dollars < 1) return null;
  return Math.round(dollars * 100);
}

export function validateBankWithdrawPrereq(stripeConnectComplete: boolean | undefined): string | null {
  if (stripeConnectComplete === false) {
    return "Connect your bank account in Stripe before requesting a bank payout.";
  }
  return null;
}

export type TrainerPayoutUi = "stay" | "connect" | "withdraw";

export function resolveTrainerPayoutUi(flags: {
  selfWithdrawEnabled?: boolean;
  withdrawEnabled?: boolean;
}): TrainerPayoutUi {
  if (flags.withdrawEnabled) return "withdraw";
  if (flags.selfWithdrawEnabled) return "connect";
  return "stay";
}
