/**
 * When the payment has not settled in time, the screen must be left, not kept behind its
 * spinner: the card is already charged and a second attempt would charge it again.
 */
import React from "react";
import { act, create } from "react-test-renderer";

const mockRunTopUp = jest.fn();
const mockRunNativePay = jest.fn();
const mockGoBack = jest.fn();
const mockInfo = jest.fn();

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: {}, isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("@stripe/stripe-react-native", () => ({
  PlatformPayButton: require("../../auth/__tests__/support/rn").host("PlatformPayButton"),
  PlatformPay: { ButtonType: {}, ButtonStyle: {} },
}));
jest.mock("@react-navigation/native", () => ({ useFocusEffect: () => undefined }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: {}, FadeInDown: {} }));
jest.mock("../../ai/zizzyStore", () => ({ useZizzyStore: {} }));
jest.mock("../../../components/brand/NetQwixLoader", () => ({ NetQwixLoader: () => null }));
jest.mock("../../../components/ui", () => {
  const React = require("react");
  const { host } = require("../../auth/__tests__/support/rn");
  return {
    ...Object.fromEntries(
      ["Banner", "Button", "Card", "ConfirmSheet", "IconTile", "StaggerIn", "Icon"].map((n) => [n, host(n)])
    ),
    KeyboardAwareScrollScreen: (p: { children: unknown; footer: unknown }) =>
      React.createElement("Screen", null, p.children, p.footer),
  };
});
jest.mock("../components/WalletAmountField", () => ({ WalletAmountField: () => null }));
jest.mock("../components/WalletPresetChips", () => ({ WalletPresetChips: () => null }));
jest.mock("../components/WalletPinSetupBanner", () => ({ WalletPinSetupBanner: () => null }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../../lib/haptics", () => ({ haptics: { success: jest.fn() } }));
jest.mock("../../../lib/ui/notify", () => ({ notify: { info: mockInfo, error: jest.fn() } }));
jest.mock("../../../constants/accountType", () => ({ AccountType: { TRAINEE: "Trainee" } }));
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ accountType: "Trainee" }) }));
jest.mock("../hooks/useWalletTopUpFlow", () => ({
  useWalletTopUpFlow: () => ({
    phase: "idle",
    runTopUp: mockRunTopUp,
    runNativePayTopUp: mockRunNativePay,
    nativePaySupported: true,
    bonusPreview: null,
  }),
}));
jest.mock("../hooks/useWalletBalance", () => ({
  useWalletBalance: () => ({ data: { pinSet: true }, refetch: jest.fn() }),
}));
jest.mock("../../../navigation/useShellHeaderTitle", () => ({ useShellHeaderTitle: () => undefined }));
jest.mock("../../../lib/queryKeys", () => ({ queryKeys: { wallet: {} } }));
jest.mock("../../../lib/network/requireOnlineForMoney", () => ({ requireOnlineForMoney: () => true }));
jest.mock("../../../lib/timing", () => ({
  useSubmitGuard: () => ({ submitting: false, guard: (run: () => unknown) => run() }),
}));
jest.mock("../walletApi", () => ({ fetchWalletConfig: jest.fn() }));
jest.mock("../../../config/env", () => ({ STRIPE_APPLE_MERCHANT_IDENTIFIER: "" }));

import { WalletTopUpScreen } from "../screens/WalletTopUpScreen";

const stillProcessing = { ok: false, code: "timeout", message: "still processing" };

it.each([
  ["card", "Button", mockRunTopUp],
  ["native pay", "PlatformPayButton", mockRunNativePay],
])("leaves the screen and says so when a %s payment is still processing", async (_how, button, run) => {
  jest.clearAllMocks();
  run.mockResolvedValue(stillProcessing);
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      React.createElement(WalletTopUpScreen as React.ComponentType<any>, {
        navigation: { goBack: mockGoBack },
        route: {},
      })
    );
  });
  await act(async () => {
    tree.root.findByType(button as never).props.onPress();
  });
  expect(mockInfo).toHaveBeenCalledWith("still processing");
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});
