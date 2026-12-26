/** "Wallet security" must open the PIN screen; Wallet home offers no way to it once a PIN is set. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return { ListRow: host("ListRow"), SettingsAccordion: host("Accordion") };
});
const mockOpen = jest.fn();
jest.mock("../../../navigation/openShellSurface", () => ({
  openShellSurface: (...a: unknown[]) => mockOpen(...a),
  openHomeStackScreen: jest.fn(),
}));
jest.mock("../components/SettingsSwitchRow", () => ({ SettingsSwitchRow: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { SecuritySection } from "../components/sections/SecuritySection";

it("opens the wallet on its security screen", () => {
  let tree!: ReactTestRenderer;
  const navigation = {};
  act(() => {
    tree = create(
      React.createElement(SecuritySection, {
        prefs: {} as never,
        navigation: navigation as never,
        onLayout: () => {},
        enterIndex: 0,
      })
    );
  });
  const row = tree.root.find(
    (n) => (n.type as unknown) === "ListRow" && n.props.title === "settings.walletSecurity"
  );
  act(() => row.props.onPress());
  expect(mockOpen).toHaveBeenCalledWith(navigation, {
    surfaceId: "wallet",
    walletScreen: "WalletSecurity",
  });
});
