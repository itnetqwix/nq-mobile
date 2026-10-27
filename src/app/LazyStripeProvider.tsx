import React, { useEffect, useState, type ReactNode } from "react";
import {
  STRIPE_APPLE_MERCHANT_IDENTIFIER,
  STRIPE_PUBLISHABLE_KEY,
  stripePublishableKeyMode,
} from "../config/env";

type Props = {
  children: ReactNode;
};

/**
 * Loads @stripe/stripe-react-native after first frame so its React 19 forwardRef
 * warning and native init do not run during the initial module graph.
 *
 * Fail closed when EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing — never use a
 * fake pk_test_placeholder against live PaymentIntents.
 */
export function LazyStripeProvider({ children }: Props) {
  const [StripeProvider, setStripeProvider] = useState<
    React.ComponentType<{
      children: ReactNode;
      publishableKey: string;
      merchantIdentifier?: string;
    }> | null
  >(null);

  useEffect(() => {
    if (!STRIPE_PUBLISHABLE_KEY) return;
    const frame = requestAnimationFrame(() => {
      const mod = require("@stripe/stripe-react-native") as typeof import("@stripe/stripe-react-native");
      setStripeProvider(() => mod.StripeProvider as unknown as React.ComponentType<{ children: ReactNode; publishableKey: string; merchantIdentifier?: string }>);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  if (!STRIPE_PUBLISHABLE_KEY) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn(
        "[nq-mobile] EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing — card checkout disabled."
      );
    }
    return <>{children}</>;
  }

  if (__DEV__ && stripePublishableKeyMode() === "live") {
    // eslint-disable-next-line no-console
    console.warn(
      "[nq-mobile] EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is a LIVE key in a dev build — " +
        "checkout will fail against any test-mode backend and any real payment sheet is a live charge."
    );
  }

  if (!StripeProvider) {
    return <>{children}</>;
  }

  return (
    <StripeProvider
      publishableKey={STRIPE_PUBLISHABLE_KEY}
      merchantIdentifier={STRIPE_APPLE_MERCHANT_IDENTIFIER || undefined}
    >
      {children}
    </StripeProvider>
  );
}
