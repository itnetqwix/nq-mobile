/** The PIN screen opens in "verify" when a PIN exists, and in "create" only when none does. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { getPinSessionToken } from "../security/pinSessionStore";
import { WalletSecurityScreen } from "../screens/WalletSecurityScreen";

let mockBalance: { data?: { pinSet: boolean }; isLoading: boolean; isFetching: boolean };

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("AnimatedView") },
  FadeInDown: { duration: () => undefined },
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: false,
});
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock("../../../components/ui", () => {
  const { host, uiKit } = require("../../auth/__tests__/support/rn");
  return {
    ...uiKit(),
    GroupedRows: host("GroupedRows"),
    IconTile: host("IconTile"),
    ListRow: host("ListRow"),
    StaggerIn: host("StaggerIn"),
  };
});
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../settings/components/OtpCodeInput", () => ({ OtpCodeInput: () => null }));
jest.mock("../../settings/components/SettingsSwitchRow", () => ({ SettingsSwitchRow: () => null }));
jest.mock("../../../lib/ui/notify", () => ({ notify: { success: jest.fn(), info: jest.fn() } }));
jest.mock("../../../lib/haptics", () => ({ haptics: { error: jest.fn() } }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/security/biometricGate", () => ({
  biometricWalletLabel: async () => "Face ID",
  isBiometricWalletEnabled: async () => false,
  isDeviceBiometricAvailable: async () => false,
  promptDeviceBiometric: jest.fn(),
  requireBiometricForWallet: jest.fn(),
  setBiometricWalletEnabled: jest.fn(),
}));
jest.mock("../../../lib/security/deviceIntegrity", () => ({
  checkDeviceIntegrity: async () => ({ compromised: false }),
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "failed" }));
jest.mock("../walletApi", () => ({}));
jest.mock("../../../lib/queryKeys", () => ({ queryKeys: { wallet: { all: [] } } }));
jest.mock("../hooks/useWalletBalance", () => ({ useWalletBalance: () => mockBalance }));
jest.mock("../security/PinPad", () => ({ PinPad: () => null }));
jest.mock("../security/pinSessionStore", () => ({
  getPinSessionToken: jest.fn(async () => null),
  savePinSession: jest.fn(),
}));
jest.mock("../../../navigation/useShellHeaderTitle", () => ({ useShellHeaderTitle: jest.fn() }));
jest.mock("../../verification/components/MoneyBlockedNotice", () => ({ MoneyBlockedNotice: () => null }));
jest.mock("../../verification/softGate/TrainerSoftGateContext", () => ({
  useTrainerSoftGate: () => ({ moneyBlocked: false }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const loading = { isLoading: true, isFetching: true };
const loaded = (pinSet: boolean) => ({ data: { pinSet }, isLoading: false, isFetching: false });

let tree: TestRenderer.ReactTestRenderer;
const render = async () => {
  await act(async () => {
    tree = TestRenderer.create(React.createElement(WalletSecurityScreen));
  });
};
const rerender = async () => {
  await act(async () => tree.update(React.createElement(WalletSecurityScreen)));
};
const labels = () => tree.root.findAll((n) => n.type === ("Button" as never)).map((n) => n.props.label);
const row = (title: string) =>
  tree.root.find((n) => n.type === ("ListRow" as never) && n.props.title === title);

afterEach(() => act(() => tree.unmount()));

it("asks to verify when a PIN already exists", async () => {
  mockBalance = loading;
  await render();
  mockBalance = loaded(true);
  await rerender();
  expect(labels()).toEqual(["wallet.verifyPinSession"]);
});

it("asks to create a PIN when there is none", async () => {
  mockBalance = loaded(false);
  await render();
  expect(labels()).toEqual(["wallet.continue"]);
});

it("switches to verify when a stale balance said there was no PIN", async () => {
  mockBalance = loaded(false);
  await render();
  mockBalance = loaded(true);
  await rerender();
  expect(labels()).toEqual(["wallet.verifyPinSession"]);
});

it("stays on the new-PIN step after Change PIN, even when the balance refreshes", async () => {
  (getPinSessionToken as jest.Mock).mockResolvedValueOnce("session-token");
  mockBalance = loaded(true);
  await render();
  await act(async () => row("wallet.changePin").props.onPress());
  expect(labels()).toEqual(["wallet.continue", "wallet.cancel"]);
  mockBalance = loaded(true);
  await rerender();
  expect(labels()).toEqual(["wallet.continue", "wallet.cancel"]);
});
