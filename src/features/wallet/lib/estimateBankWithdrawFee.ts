/**
 * Client-side estimate matching backend computeWithdrawalSettlement (US default).
 * Bank cash-out only — wallet_internal has no fee.
 */
export type WithdrawFeeRegion = "US" | "CA" | "GB" | "EU";

const FEES: Record<WithdrawFeeRegion, { bps: number; fixedMinor: number }> = {
  US: { bps: 25, fixedMinor: 25 },
  CA: { bps: 25, fixedMinor: 25 },
  GB: { bps: 20, fixedMinor: 20 },
  EU: { bps: 25, fixedMinor: 25 },
};

export function estimateBankWithdrawFeeMinor(
  grossMinor: number,
  region: WithdrawFeeRegion = "US"
): { feeMinor: number; netMinor: number } {
  const gross = Math.max(0, Math.round(Number(grossMinor) || 0));
  const fee = FEES[region] || FEES.US;
  const percentFee = Math.round(gross * (fee.bps / 10000));
  const feeMinor = Math.min(gross, Math.max(0, fee.fixedMinor) + percentFee);
  return { feeMinor, netMinor: Math.max(0, gross - feeMinor) };
}

export function resolveWithdrawFeeRegion(
  currency?: string | null
): WithdrawFeeRegion {
  const c = String(currency || "USD").toUpperCase();
  if (c === "CAD") return "CA";
  if (c === "GBP") return "GB";
  if (c === "EUR") return "EU";
  return "US";
}
