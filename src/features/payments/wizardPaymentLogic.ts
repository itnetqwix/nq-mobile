import type { PricingPaymentMethodHint } from "../../lib/payments/pricingQuoteHint";
import { resolvePaymentMethodHint } from "../../lib/payments/pricingQuoteHint";

export function resolveWizardPayableAmount(opts: {
  payableAmountProp?: number | null;
  promoValid?: boolean;
  promoFinalAmount?: number | null;
  expectedPrice: number;
}): number {
  if (opts.payableAmountProp != null) return opts.payableAmountProp;
  if (opts.promoValid && opts.promoFinalAmount != null) {
    return Number(opts.promoFinalAmount);
  }
  return opts.expectedPrice;
}

export function shouldSkipPaymentIntent(payableAmount: number, expectedPrice: number): boolean {
  return payableAmount <= 0 || expectedPrice <= 0;
}

export function resolveWizardPaymentMethodHint(
  canPayWithWallet: boolean,
  availableDollars: number,
  chargeDollars: number
): PricingPaymentMethodHint {
  if (canPayWithWallet) return "wallet_us";
  return resolvePaymentMethodHint(availableDollars, chargeDollars);
}

export function resolveWizardChargeTotal(
  quoteChargeTotalCents: number | null | undefined,
  priceInfoAmount: number | undefined,
  payableAmount: number
): number {
  if (quoteChargeTotalCents != null) return quoteChargeTotalCents / 100;
  return priceInfoAmount ?? payableAmount;
}

/** Split a charge total across wallet balance and card when partially funded. */
export function resolveMixedPortions(
  chargeTotalDollars: number,
  walletAvailableDollars: number
): { walletPortion: number; cardPortion: number; canPayMixed: boolean } {
  if (chargeTotalDollars <= 0 || walletAvailableDollars <= 0) {
    return { walletPortion: 0, cardPortion: Math.max(0, chargeTotalDollars), canPayMixed: false };
  }
  const walletPortion = Math.min(walletAvailableDollars, chargeTotalDollars);
  const cardPortion = Math.max(0, chargeTotalDollars - walletPortion);
  return {
    walletPortion,
    cardPortion,
    canPayMixed: walletPortion > 0 && cardPortion > 0.009,
  };
}

/** CTA phases after Pay & send — requesting must outrank the paid checkmark flash. */
export type CheckoutCtaPhase = "idle" | "paying" | "paid" | "requesting";

export function resolveCheckoutCtaPhase(opts: {
  paying: boolean;
  paySuccess: boolean;
  confirming: boolean;
}): CheckoutCtaPhase {
  if (opts.confirming) return "requesting";
  if (opts.paySuccess) return "paid";
  if (opts.paying) return "paying";
  return "idle";
}

export function checkoutCtaPhaseLabel(
  phase: CheckoutCtaPhase,
  opts: { isFree: boolean; idleLabel: string }
): string {
  switch (phase) {
    case "paying":
      return opts.isFree ? "Preparing request…" : "Processing payment…";
    case "paid":
      return opts.isFree ? "Ready" : "Payment processed";
    case "requesting":
      return "Requesting live lesson…";
    default:
      return opts.idleLabel;
  }
}
