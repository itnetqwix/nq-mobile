/**
 * An expert who has applied and is not approved yet gets 403 on wallet PIN, withdrawals and
 * payout preference, even during the grace period. The status says so with `money_blocked`;
 * servers without that field block nothing here.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let mockStatus: Record<string, unknown> | undefined;

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mockStatus, isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("../../auth/context/AuthContext", () => ({
  useAuth: () => ({ status: "signedIn", accountType: "Trainer", user: { account_type: "Trainer" } }),
}));
jest.mock("../../../api/client", () => ({ apiClient: {} }));
jest.mock("../../../config/apiRoutes", () => ({ API_ROUTES: {} }));
jest.mock("../../../lib/queryKeys", () => ({ queryKeys: { verification: { status: ["v"] }, wallet: {} } }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: {}, FadeInDown: {} }));
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return Object.fromEntries(["Banner", "Button", "Chip", "Card", "Icon"].map((n) => [n, host(n)]));
});
jest.mock("../components/WalletAmountField", () => ({ WalletAmountField: () => null }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "" }));
jest.mock("../../../lib/ui/notify", () => ({ notify: {} }));
jest.mock("../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("../../../lib/intl", () => ({ useCurrencyFormatter: () => () => "$0" }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../hooks/useWalletBalance", () => ({
  useWalletBalance: () => {
    throw new Error("the wallet form must not be on screen");
  },
}));
jest.mock("../security/PinVerifyModal", () => ({ PinVerifyModal: () => null }));
jest.mock("../security/PinPad", () => ({ PinPad: () => null }));
jest.mock("../security/pinSessionStore", () => ({}));
jest.mock("../walletApi", () => ({}));
jest.mock("../../settings/components/OtpCodeInput", () => ({ OtpCodeInput: () => null }));
jest.mock("../../settings/components/SettingsSwitchRow", () => ({ SettingsSwitchRow: () => null }));
jest.mock("../../../lib/security/biometricGate", () => ({}));
jest.mock("../../../lib/security/deviceIntegrity", () => ({}));
jest.mock("../../../navigation/useShellHeaderTitle", () => ({ useShellHeaderTitle: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { TrainerSoftGateProvider, useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import { TrainerWithdrawSection } from "../components/TrainerWithdrawSection";
import { WalletSecurityScreen } from "../screens/WalletSecurityScreen";

function render(child: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(TrainerSoftGateProvider, null, child));
  });
  return tree;
}

function blockedFor(status: Record<string, unknown> | undefined): boolean {
  mockStatus = status;
  let blocked: boolean | undefined;
  function Probe() {
    blocked = useTrainerSoftGate().moneyBlocked;
    return null;
  }
  render(React.createElement(Probe));
  return blocked as boolean;
}

const notice = (tree: ReactTestRenderer) =>
  tree.root.findByType("Banner" as never).props as { title: string; description: string };

it("takes the block from the status, and none from a server without the field", () => {
  expect(blockedFor({ money_blocked: true, soft_gate: false, in_grace_period: true })).toBe(true);
  expect(blockedFor({ money_blocked: false })).toBe(false);
  expect(blockedFor({ soft_gate: false })).toBe(false);
});

it.each([
  ["withdrawals", TrainerWithdrawSection],
  ["the wallet PIN screen", WalletSecurityScreen],
])("explains the block instead of offering %s", (_what, Component) => {
  mockStatus = { money_blocked: true };
  const tree = render(React.createElement(Component as React.ComponentType));
  expect(notice(tree).title).toBe("wallet.moneyBlocked.title");
  expect(notice(tree).description).toBe("wallet.moneyBlocked.body");
});
