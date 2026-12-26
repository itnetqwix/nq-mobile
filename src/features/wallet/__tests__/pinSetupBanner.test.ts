/** Outside a payment the banner must not speak as if one were waiting. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/navigationRef", () => ({ navigateToWalletSecurity: jest.fn() }));
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return Object.fromEntries(["AppText", "Button", "IconTile", "StaggerIn"].map((n) => [n, host(n)]));
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { WalletPinSetupBanner } from "../components/WalletPinSetupBanner";

const textOf = (props: object) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(WalletPinSetupBanner, props));
  });
  return JSON.stringify(tree.toJSON());
};

it("tells someone in checkout to come back and pay", () => {
  expect(textOf({})).toContain("return to complete payment");
});

it("says nothing about a pending payment outside checkout", () => {
  const out = textOf({ inCheckout: false });
  expect(out).not.toMatch(/this size|complete payment/);
  expect(out).toContain("Set up your wallet PIN");
});
