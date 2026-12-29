/**
 * The hand-rolled bottom sheets (the shared Sheet already does this) have to keep their buttons
 * clear of the Android navigation bar and the iOS home bar.
 */
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";

const mockPlatform = { OS: "ios" };
jest.mock("react-native", () =>
  require("../../../features/auth/__tests__/support/rn").reactNative({
    Platform: mockPlatform,
  })
);
jest.mock("react-native-safe-area-context", () => {
  const insets = { top: 59, bottom: 48, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets };
});
// Every space step is 8 here, so a sheet clear of the bar pads by 48 + 8.
jest.mock("../../../theme", () => require("../../../features/auth/__tests__/support/rn").theme());
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({ useOverlaySheetStyles: () => ({}) }));
jest.mock("../../../lib/keyboard/useAndroidKeyboardOverlap", () => ({
  useAndroidKeyboardOverlap: () => ({ overlap: 0, onLayout: () => undefined }),
}));
jest.mock("../../../components/ui", () => require("../../../features/auth/__tests__/support/rn").uiKit());
jest.mock("@/components/ui", () => require("../../../features/auth/__tests__/support/rn").uiKit(), {
  virtual: true,
});
jest.mock("../../../components/ui/ErrorState", () => ({
  ErrorState: require("../../../features/auth/__tests__/support/rn").host("ErrorState"),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../../features/auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: (e: Error) => e.message }));
jest.mock("../../../lib/idempotency", () => ({ newIdempotencyKey: () => "key" }));
jest.mock("../../../config/env", () => ({ STRIPE_APPLE_MERCHANT_IDENTIFIER: "merchant.test" }));
jest.mock("@stripe/stripe-react-native", () => ({
  useStripe: () => ({ initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn() }),
}));
jest.mock("../../../features/wallet/hooks/useWalletBalance", () => ({
  useWalletBalance: () => ({ data: undefined }),
}));
const mockVerifyWalletPin = jest.fn();
jest.mock("../../../features/wallet/walletApi", () => ({
  verifyWalletPin: (...a: unknown[]) => mockVerifyWalletPin(...a),
}));
jest.mock("../../../lib/security/biometricGate", () => ({
  requireBiometricForWallet: () => Promise.resolve(true),
}));
jest.mock("../../../features/wallet/security/pinSessionStore", () => ({ savePinSession: jest.fn() }));
jest.mock("../../../features/wallet/security/PinPad", () => ({
  PinPad: require("../../../features/auth/__tests__/support/rn").host("PinPad"),
}));
jest.mock("../../../features/ai/aiConsent", () => ({ AI_PROVIDER_NAME: "AI", ensureAiConsent: jest.fn() }));
const mockFetchTranscript = jest.fn();
jest.mock("../../../features/tips/tipsApi", () => ({
  fetchTipQuote: () =>
    Promise.resolve({
      currency: "USD",
      presets: [],
      minTipMinor: 100,
      remainingMinor: 1000,
      maxPercentOfSession: 20,
    }),
  createSessionTip: jest.fn(),
  confirmSessionTip: jest.fn(),
  formatMinor: (n: number) => String(n),
  formatTimestamp: (n: number) => String(n),
  fetchTranscript: (...a: unknown[]) => mockFetchTranscript(...a),
  setTranscriptConsent: jest.fn(),
}));

import { PhoneCountryInput } from "../../../features/auth/components/PhoneCountryInput";
import { SessionRecordingPasswordSheet } from "../../../features/dashboard/components/locker/SessionRecordingPasswordSheet";
import { TipSheet } from "../../../features/tips/TipSheet";
import { TranscriptSheet } from "../../../features/tips/TranscriptSheet";
import { PinVerifyModal } from "../../../features/wallet/security/PinVerifyModal";
import { PHONE_COUNTRIES } from "../../../lib/phone/countryDialCodes";
import { tick } from "../../../features/auth/__tests__/support/rn";

const noop = () => undefined;
let tree!: ReactTestRenderer;

async function render(element: React.ReactElement) {
  await act(async () => {
    tree = create(element);
    await tick();
  });
}

const hosts = (name: string) => tree.root.findAll((n) => (n.type as unknown) === name);
const flat = (n: ReactTestInstance): Record<string, unknown> =>
  Object.assign({}, ...[n.props.style].flat(3));
const textOf = () =>
  hosts("Text")
    .map((n) => [n.props.children].flat().join(""))
    .join("\n");

beforeEach(() => {
  mockPlatform.OS = "ios";
  mockVerifyWalletPin.mockReset();
  mockFetchTranscript.mockReset();
  mockFetchTranscript.mockResolvedValue({ status: "none", transcript: null });
});
afterEach(() => act(() => tree.unmount()));

const tipSheet = () =>
  React.createElement(TipSheet, { visible: true, sessionId: "s1", onClose: noop });
const transcriptSheet = () =>
  React.createElement(TranscriptSheet, { visible: true, bookingId: "b1", onClose: noop });

it.each([
  ["tip sheet", tipSheet],
  ["transcript sheet", transcriptSheet],
  [
    "recording password sheet",
    () =>
      React.createElement(SessionRecordingPasswordSheet, {
        visible: true,
        mode: "open",
        onClose: noop,
        onSubmit: noop,
      }),
  ],
  ["PIN sheet", () => React.createElement(PinVerifyModal, { visible: true, onClose: noop, onVerified: noop })],
  [
    "country list",
    () =>
      React.createElement(PhoneCountryInput, {
        country: PHONE_COUNTRIES[0],
        nationalNumber: "",
        onChangeCountry: noop,
        onChangeNational: noop,
      }),
  ],
])("%s ends above the system bar", async (_name, element) => {
  await render(element());
  const padded = tree.root.findAll((n) => typeof n.type === "string" && flat(n).paddingBottom === 56);
  expect(padded).toHaveLength(1);
});

it.each([
  ["ios", "Card · Apple Pay", "Google Pay"],
  ["android", "Card · Google Pay", "Apple Pay"],
])("the tip sheet names only the wallet %s has", async (os, label, other) => {
  mockPlatform.OS = os;
  await render(tipSheet());
  expect(textOf()).toContain(label);
  expect(textOf()).not.toContain(other);
});

describe("a transcript that cannot be loaded", () => {
  it("stops spinning, says so, and loads again on retry", async () => {
    mockFetchTranscript.mockRejectedValueOnce(new Error("offline"));
    await render(transcriptSheet());
    expect(hosts("ActivityIndicator")).toHaveLength(0);
    const [failed] = hosts("ErrorState");

    await act(async () => {
      failed!.props.onRetry();
      await tick();
    });
    expect(hosts("ErrorState")).toHaveLength(0);
    expect(textOf()).toContain("Get an AI-written transcript");
  });
});

describe("the PIN sheet forgets the digits", () => {
  const onClose = jest.fn();
  const digits = () => hosts("PinPad")[0]!.props.value;
  const press = async (label: string) => {
    await act(async () => {
      hosts("Button")
        .find((n) => n.props.label === label)!
        .props.onPress();
      await tick();
    });
  };
  const typePin = () => act(() => hosts("PinPad")[0]!.props.onChange("123456"));
  const open = () =>
    render(React.createElement(PinVerifyModal, { visible: true, onClose, onVerified: noop }));

  it("after a wrong PIN", async () => {
    mockVerifyWalletPin.mockRejectedValue(new Error("Wrong PIN"));
    await open();
    typePin();
    await press("Confirm PIN");
    expect(mockVerifyWalletPin).toHaveBeenCalledWith("123456");
    expect(digits()).toBe("");
  });

  it("on Cancel", async () => {
    await open();
    typePin();
    await press("Cancel");
    expect(onClose).toHaveBeenCalled();
    expect(digits()).toBe("");
  });

  it("on the Android back button", async () => {
    await open();
    typePin();
    act(() => hosts("Modal")[0]!.props.onRequestClose());
    expect(digits()).toBe("");
  });
});
