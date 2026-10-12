import { useCallback, useState } from "react";
import type { PricingQuote } from "../../payments/pricingTypes";

export type PaymentMethodKind = "wallet" | "card" | "mixed";

export type PaymentCompletePayload = {
  paymentIntentId: string | null;
  chargingPrice: number;
  paymentMethod?: PaymentMethodKind;
  walletAmount?: number;
  pinSessionToken?: string;
  quoteId?: string;
  pricingQuote?: PricingQuote | null;
};

/**
 * Payment state shared by the instant and scheduled booking wizards: what the Pay step reports back
 * (intent, method, wallet portion, PIN token, quote) plus the price that will be charged.
 */
export function useBookingPayment() {
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKind | undefined>();
  const [pinSessionToken, setPinSessionToken] = useState<string | undefined>();
  const [walletAmount, setWalletAmount] = useState<number | undefined>();
  const [quoteId, setQuoteId] = useState<string | undefined>();
  const [chargingPrice, setChargingPrice] = useState(0);
  const [pricingQuote, setPricingQuote] = useState<PricingQuote | null>(null);

  const handlePaymentComplete = useCallback((payload: PaymentCompletePayload) => {
    setPaymentIntentId(payload.paymentIntentId);
    setChargingPrice(payload.chargingPrice);
    setPaymentMethod(payload.paymentMethod);
    setWalletAmount(payload.walletAmount);
    setPinSessionToken(payload.pinSessionToken);
    setQuoteId(payload.quoteId ?? payload.pricingQuote?.quoteId);
    if (payload.pricingQuote) setPricingQuote(payload.pricingQuote);
  }, []);

  /** Wizard closed or restarted. (Wallet portion and quote are cleared by their own effects.) */
  const resetPayment = useCallback(() => {
    setPaymentIntentId(null);
    setPaymentMethod(undefined);
    setPinSessionToken(undefined);
    setQuoteId(undefined);
    setChargingPrice(0);
  }, []);

  return {
    paymentIntentId,
    setPaymentIntentId,
    paymentMethod,
    pinSessionToken,
    walletAmount,
    quoteId,
    setQuoteId,
    chargingPrice,
    setChargingPrice,
    pricingQuote,
    setPricingQuote,
    handlePaymentComplete,
    resetPayment,
  };
}
