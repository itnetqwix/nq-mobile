/** Wallet step-up threshold default — cents ($100). Matches backend WALLET_CONFIG. */
export const DEFAULT_WITHDRAW_STEP_UP_MINOR = 10_000;

export function withdrawRequiresPin(
  amountMinor: number,
  opts?: {
    stepUpThresholdMinor?: number;
    method?: "wallet_internal" | "bank";
    pinSet?: boolean;
  }
): boolean {
  if (opts?.pinSet === false) return true;
  if (opts?.method === "bank") return true;
  const threshold = opts?.stepUpThresholdMinor ?? DEFAULT_WITHDRAW_STEP_UP_MINOR;
  return amountMinor >= threshold;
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

/**
 * Trainer payout destination UI:
 * - connect: Stripe bank/debit not ready yet — always allow onboarding
 * - withdraw: Connect ready + self-withdraw enabled — show cash-out form
 * - stay: Connect ready but manual withdraw off — preference only
 */
export function resolveTrainerPayoutUi(flags: {
  selfWithdrawEnabled?: boolean;
  withdrawEnabled?: boolean;
  bankPayoutReady?: boolean;
}): TrainerPayoutUi {
  if (flags.withdrawEnabled) return "withdraw";
  if (flags.bankPayoutReady) return "stay";
  return "connect";
}
