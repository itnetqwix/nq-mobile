import { useEffect, useState } from "react";
import { resolvePaymentMethodHint } from "../../lib/payments/pricingQuoteHint";
import {
  fetchSessionPricingQuote,
  type SessionQuoteProduct,
} from "./fetchSessionPricingQuote";
import type { PricingQuote } from "./pricingTypes";

/** Mirrors web `useInstantPricingQuote` — stable pre-quote amount for hints, no refetch loops. */
export function useSessionPricingQuote(args: {
  enabled: boolean;
  productType: SessionQuoteProduct;
  trainerId: string;
  expectedPrice: number;
  /** Post-promo payable used for skip guard + payment-method hint (not quote charge total). */
  preQuoteAmount: number;
  promoDiscountAmount: number;
  promoSponsorType?: "platform" | "trainer";
  walletAvailable: number;
  user?: Record<string, unknown> | null;
  scheduledAt?: string;
}) {
  const [quote, setQuote] = useState<PricingQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  useEffect(() => {
    if (
      !args.enabled ||
      !args.trainerId ||
      args.expectedPrice <= 0 ||
      args.preQuoteAmount <= 0
    ) {
      setQuote(null);
      setQuoteLoading(false);
      return;
    }

    let cancelled = false;
    const hint = resolvePaymentMethodHint(args.walletAvailable, args.preQuoteAmount);
    setQuoteLoading(true);
    // ponytail: keep prior quote visible for hook consumers; breakdown UI ignores stale fees while loading.

    void fetchSessionPricingQuote({
      productType: args.productType,
      sessionSubtotalCents: Math.round(args.expectedPrice * 100),
      trainerId: args.trainerId,
      promoDiscountCents: Math.round(args.promoDiscountAmount * 100),
      promoSponsorType: args.promoSponsorType,
      user: args.user,
      paymentMethodHint: hint,
      scheduledAt: args.scheduledAt,
    })
      .then((q) => {
        if (!cancelled) setQuote(q);
      })
      .catch(() => {
        if (!cancelled) setQuote(null);
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    args.enabled,
    args.productType,
    args.trainerId,
    args.expectedPrice,
    args.preQuoteAmount,
    args.promoDiscountAmount,
    args.promoSponsorType,
    args.walletAvailable,
    args.user,
    args.scheduledAt,
  ]);

  return { quote, quoteLoading };
}
