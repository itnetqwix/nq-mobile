import { chargeTotalDollars, feeRowsFromQuote, promoDiscountFromQuote, resolveBreakdownTotal } from "../../payments/pricingTypes";

describe("pricingTypes", () => {
  it("chargeTotalDollars converts cents to dollars", () => {
    expect(chargeTotalDollars({ quoteId: "q1", chargeTotalCents: 5025, breakdown: [] })).toBe(50.25);
    expect(chargeTotalDollars(null)).toBeNull();
  });

  it("feeRowsFromQuote omits subtotal, total, and promo rows", () => {
    const rows = feeRowsFromQuote({
      quoteId: "q1",
      chargeTotalCents: 5000,
      breakdown: [
        { key: "session_subtotal", label: "Session", amountMinor: 4000 },
        { key: "promo_discount", label: "Promo", amountMinor: -500 },
        { key: "trainee_platform_fee", label: "Platform fee", amountMinor: 300 },
        { key: "trainer_platform_fee", label: "Service fee", amountMinor: 200 },
        { key: "total", label: "Total", amountMinor: 5000 },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.key)).toEqual(["trainee_platform_fee", "trainer_platform_fee"]);
  });

  it("promoDiscountFromQuote returns absolute discount dollars", () => {
    expect(
      promoDiscountFromQuote({
        quoteId: "q1",
        chargeTotalCents: 4500,
        breakdown: [{ key: "promo_discount", label: "Promo", amountMinor: -500 }],
      })
    ).toBe(5);
  });

  it("resolveBreakdownTotal prefers quote charge over pre-fee payableAmount", () => {
    const quote = {
      quoteId: "q1",
      chargeTotalCents: 5525,
      breakdown: [],
    };
    expect(
      resolveBreakdownTotal({
        pricingQuote: quote,
        payableAmount: 40,
        sessionSubtotal: 50,
      })
    ).toBe(55.25);
    expect(
      resolveBreakdownTotal({
        payableAmount: 40,
        sessionSubtotal: 50,
      })
    ).toBe(40);
  });
});
