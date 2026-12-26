/** A card set-up failure must not take the wallet away from a member who has the balance. */
import React from "react";
import { act, create } from "react-test-renderer";

let mockCanPayWithWallet = true;

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@stripe/stripe-react-native", () => ({
  useStripe: () => ({ initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn() }),
}));
jest.mock("../../../config/env", () => ({
  isStripePublishableKeyConfigured: () => true,
  STRIPE_APPLE_MERCHANT_IDENTIFIER: "",
}));
jest.mock("../../../theme", () => {
  const t = require("../../auth/__tests__/support/rn").theme();
  return { ...t, useStaticStyles: t.useThemedStyles };
});
jest.mock("@/components/ui", () => ({ Icon: () => null }));
jest.mock("../../../components/ui/ProfileAvatar", () => ({ ProfileAvatar: () => null }));
jest.mock("../components/sharedStepStyles", () => ({ useSharedStepStyles: () => ({}) }));
jest.mock("../../../components/payments/PlatformPayButtonRow", () => ({ PlatformPayButtonRow: () => null }));
jest.mock("../../../components/payments/SavedCardHint", () => ({ SavedCardHint: () => null }));
jest.mock("../../../lib/motion/LoadingSuccessLabel", () => ({ LoadingSuccessLabel: () => null }));
jest.mock("../../../lib/haptics", () => ({ haptics: { error: jest.fn(), success: jest.fn() } }));
jest.mock("../../../lib/intl", () => ({
  useActiveCurrency: () => "USD",
  useCurrencyFormatter: () => (n: number) => "$" + n,
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));
jest.mock("../../../lib/idempotency", () => ({ stableIdempotencyKey: () => "key" }));
jest.mock("../../../lib/pendingPaymentGuard", () => ({}));
jest.mock("../../../lib/network/requireOnlineForMoney", () => ({ requireOnlineForMoney: () => true }));
jest.mock("../../../lib/networkStatusStore", () => ({ useNetworkOnline: () => true }));
jest.mock("../../../lib/payments/parseCreatePaymentIntentResponse", () => ({
  resolvePaymentIntentBookingType: () => "session",
}));
jest.mock("../../payments/createPaymentIntentApi", () => ({
  createPaymentIntent: jest.fn(async () => {
    throw new Error("Card checkout is unavailable");
  }),
}));
jest.mock("../../payments/fetchSessionPricingQuote", () => ({
  fetchSessionPricingQuote: jest.fn(async () => ({ quoteId: "q1", chargeTotalCents: 2100 })),
}));
jest.mock("../../payments/resolveTraineeBillingAddress", () => ({
  resolveTraineeBillingAddress: () => ({ country: "US" }),
}));
jest.mock("../../payments/PricingBreakdownSummary", () => ({ PricingBreakdownSummary: () => null }));
jest.mock("../../sessions/components/SessionCancellationInfo", () => ({ CancellationPolicyNote: () => null }));
jest.mock("../../bookexpert/lib/trainerUtils", () => ({
  getTrainerName: () => "Eli",
  getTrainerCategories: () => [],
}));
// Stable like the real context: a new object per render would re-quote forever.
jest.mock("../../auth/context/AuthContext", () => {
  const auth = { user: {} };
  return { useAuth: () => auth };
});
jest.mock("../../wallet/hooks/useWalletPaymentOption", () => ({
  useWalletPaymentOption: () => ({
    walletPayEnabled: true,
    canPayWithWallet: mockCanPayWithWallet,
    available: mockCanPayWithWallet ? 459.5 : 0,
    shortfall: mockCanPayWithWallet ? 0 : 21,
    needsPin: false,
    needsPinSetup: false,
    refetchBalance: jest.fn(),
  }),
}));
jest.mock("../../wallet/hooks/useDefaultSavedCard", () => ({
  useDefaultSavedCard: () => ({ label: "", isLoading: false }),
}));
jest.mock("../../wallet/components/WalletPayMethodPicker", () => ({
  WalletPayMethodPicker: require("../../auth/__tests__/support/rn").host("Picker"),
}));
jest.mock("../../wallet/components/WalletPinSetupBanner", () => ({ WalletPinSetupBanner: () => null }));
jest.mock("../../wallet/security/walletPinPaymentFlow", () => ({
  resolveWalletPinSessionForPayment: jest.fn(),
}));
jest.mock("../../../navigation/navigationRef", () => ({ navigateToWalletSecurity: jest.fn() }));
jest.mock("../../instant-lesson/booking-wizard/constants", () => ({ INSTANT_LESSON_DURATIONS: [] }));

import { WizardStepPayment } from "../components/WizardStepPayment";

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

async function renderStep() {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(
      React.createElement(WizardStepPayment, {
        trainer: { _id: "t1" },
        durationMinutes: 30,
        expectedPrice: 20,
        promoResult: null,
        couponCode: "",
        userStripeId: "",
        bookingType: "scheduled",
        onPaymentComplete: jest.fn(),
        onNext: jest.fn(),
      })
    );
  });
  await act(async () => void (await new Promise((r) => setImmediate(r))));
  return tree;
}

const byTestId = (tree: ReturnType<typeof create>, id: string) =>
  tree.root.findAll((n) => (n.type as unknown) === "Pressable" && n.props.testID === id);
const pickers = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((n) => (n.type as unknown) === "Picker");

it("still offers the wallet when card set-up fails", async () => {
  mockCanPayWithWallet = true;
  const tree = await renderStep();
  expect(JSON.stringify(tree.toJSON())).toContain("Card checkout is unavailable");
  expect(pickers(tree)).toHaveLength(1);
  const pay = byTestId(tree, "wizard-payment-wallet");
  expect(pay).toHaveLength(1);
  expect(pay[0].props.disabled).toBe(false);
});

it("shows only the error when the wallet cannot cover the price", async () => {
  mockCanPayWithWallet = false;
  const tree = await renderStep();
  expect(pickers(tree)).toHaveLength(0);
  expect(byTestId(tree, "wizard-payment-wallet")).toHaveLength(0);
  expect(byTestId(tree, "wizard-payment-primary")).toHaveLength(0);
});
