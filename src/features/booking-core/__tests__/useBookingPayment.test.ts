import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useBookingPayment } from "../hooks/useBookingPayment";

// React 19 + test renderer need this flag to treat updates as act()-wrapped.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderPayment() {
  let current!: ReturnType<typeof useBookingPayment>;
  function Probe() {
    current = useBookingPayment();
    return null;
  }
  act(() => {
    TestRenderer.create(React.createElement(Probe));
  });
  return () => current;
}

describe("useBookingPayment", () => {
  it("starts empty", () => {
    const get = renderPayment();
    expect(get().paymentIntentId).toBeNull();
    expect(get().chargingPrice).toBe(0);
    expect(get().pricingQuote).toBeNull();
    expect(get().paymentMethod).toBeUndefined();
  });

  it("stores what the Pay step reports, including the quote id from the quote", () => {
    const get = renderPayment();
    const quote = { quoteId: "q-1", chargeTotalCents: 1250 } as never;
    act(() => {
      get().handlePaymentComplete({
        paymentIntentId: "pi_1",
        chargingPrice: 12.5,
        paymentMethod: "mixed",
        walletAmount: 5,
        pinSessionToken: "pin-token",
        pricingQuote: quote,
      });
    });
    expect(get().paymentIntentId).toBe("pi_1");
    expect(get().chargingPrice).toBe(12.5);
    expect(get().paymentMethod).toBe("mixed");
    expect(get().walletAmount).toBe(5);
    expect(get().pinSessionToken).toBe("pin-token");
    expect(get().quoteId).toBe("q-1");
    expect(get().pricingQuote).toBe(quote);
  });

  it("prefers an explicit quoteId over the one on the quote", () => {
    const get = renderPayment();
    act(() => {
      get().handlePaymentComplete({
        paymentIntentId: null,
        chargingPrice: 0,
        quoteId: "explicit",
        pricingQuote: { quoteId: "from-quote" } as never,
      });
    });
    expect(get().quoteId).toBe("explicit");
  });

  it("resetPayment clears the payment fields but keeps wallet portion and quote", () => {
    const get = renderPayment();
    const quote = { quoteId: "q-2" } as never;
    act(() => {
      get().handlePaymentComplete({
        paymentIntentId: "pi_2",
        chargingPrice: 9,
        paymentMethod: "card",
        walletAmount: 3,
        pinSessionToken: "t",
        pricingQuote: quote,
      });
    });
    act(() => get().resetPayment());
    expect(get().paymentIntentId).toBeNull();
    expect(get().paymentMethod).toBeUndefined();
    expect(get().pinSessionToken).toBeUndefined();
    expect(get().quoteId).toBeUndefined();
    expect(get().chargingPrice).toBe(0);
    // Cleared by their own effects in the wizards, not by resetPayment:
    expect(get().walletAmount).toBe(3);
    expect(get().pricingQuote).toBe(quote);
  });
});
