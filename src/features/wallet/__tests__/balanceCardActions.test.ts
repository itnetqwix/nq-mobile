/** Three buttons share one row, so a long label ("Payment methods") has to wrap, not clip. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return Object.fromEntries(
    ["AppText", "ErrorState", "Icon", "PressableScale", "Skeleton", "StaggerIn"].map((n) => [n, host(n)])
  );
});
jest.mock("../../../lib/motion/useCountUp", () => ({ useCountUp: (n: number) => n }));
jest.mock("../components/WalletAmountEye", () => ({ WalletAmountEye: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { WalletBalanceCard } from "../components/WalletBalanceCard";

it("lets a long action label wrap onto a second line", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(WalletBalanceCard, {
        label: "Available",
        amount: 0,
        pinSet: true,
        formatAmount: String,
        actions: [{ key: "cards", label: "Payment methods", icon: "card-outline", onPress: () => {} }],
      })
    );
  });
  const text = tree.root.find(
    (n) => (n.type as unknown) === "AppText" && n.props.children === "Payment methods"
  );
  expect(text.props.numberOfLines).toBe(2);
  expect(text.props.style).toEqual(expect.objectContaining({ textAlign: "center" }));
});
