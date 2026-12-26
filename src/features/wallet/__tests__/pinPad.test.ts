/** The PIN keys must sit like a phone keypad: three across, with a named delete key. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => {
  const t = require("../../auth/__tests__/support/rn").theme();
  return { ...t, space: { sm: 8, md: 16, lg: 24 } };
});
jest.mock("../../../lib/haptics", () => ({ haptics: { press: jest.fn() } }));
jest.mock("@/components/ui", () => ({ Icon: () => null }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());

import { PinPad } from "../security/PinPad";

it("lays the keys out three to a row and names the delete key", () => {
  const onChange = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(PinPad, { value: "12", onChange }));
  });
  const keys = tree.root.findAll((n) => (n.type as unknown) === "Pressable");
  const style = (s: unknown) =>
    Object.assign({}, ...[typeof s === "function" ? (s as (a: object) => unknown)({}) : s].flat().filter(Boolean));
  const keyWidth = style(keys[0].props.style).width as number;
  const gridView = tree.root.find(
    (n) => (n.type as unknown) === "View" && style(n.props.style).flexWrap === "wrap"
  );
  expect(style(gridView.props.style).width).toBe(keyWidth * 3 + 8 * 2);

  const del = keys.find((k) => k.props.accessibilityLabel === "common.delete");
  expect(del).toBeDefined();
  act(() => del!.props.onPress());
  expect(onChange).toHaveBeenCalledWith("1");
});
