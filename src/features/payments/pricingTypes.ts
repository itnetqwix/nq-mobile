/** Mirrors `POST /payments/quote` and extension `pricingQuote` payloads. */

export type PricingBreakdownRow = {
  key: string;
  label: string;
  amountMinor: number;
};

export type PricingQuote = {
  quoteId: string;
  chargeTotalCents: number;
  breakdown: PricingBreakdownRow[];
  trainerNetCents?: number;
  surgeCents?: number;
  surgeLabel?: string;
  walletPortionCents?: number;
  cardPortionCents?: number;
  /** Present for `session_booking` quotes — the tiers that will be snapshotted on the booking. */
  cancellationPolicy?: {
    tiers: { minHoursBefore: number; refundPercent: number }[];
    grace?: { minutes: number; minHoursBeforeStart: number };
  } | null;
};

export function chargeTotalDollars(quote: PricingQuote | null | undefined): number | null {
  if (quote?.chargeTotalCents == null) return null;
  return quote.chargeTotalCents / 100;
}

/** Total shown in checkout breakdown — quote charge wins over pre-fee promo/session estimates. */
export function resolveBreakdownTotal(args: {
  pricingQuote?: PricingQuote | null;
  chargeTotal?: number;
  payableAmount?: number;
  sessionSubtotal: number;
}): number {
  const fromQuote = chargeTotalDollars(args.pricingQuote);
  if (fromQuote != null) return fromQuote;
  // payableAmount (post-promo) takes precedence over chargeTotal (pre-promo).
  if (args.payableAmount != null) return args.payableAmount;
  if (args.chargeTotal != null) return args.chargeTotal;
  return args.sessionSubtotal;
}

export function feeRowsFromQuote(quote: PricingQuote | null | undefined): PricingBreakdownRow[] {
  if (!quote?.breakdown?.length) return [];
  return quote.breakdown.filter(
    (row) =>
      row.key !== "session_subtotal" &&
      row.key !== "total" &&
      row.key !== "promo_discount"
  );
}

export function promoDiscountFromQuote(
  quote: PricingQuote | null | undefined
): number | undefined {
  const row = quote?.breakdown?.find((r) => r.key === "promo_discount");
  if (!row?.amountMinor) return undefined;
  return Math.abs(row.amountMinor) / 100;
}
