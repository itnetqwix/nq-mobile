/** A toggle's description is what the person agrees to, so it must be readable in full. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("View") },
  FadeIn: { duration: () => undefined },
}));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../theme/fonts", () => ({ FONT_SEMIBOLD: "x" }));
jest.mock("../../../lib/haptics", () => ({ haptics: { select: jest.fn(), tap: jest.fn() } }));
jest.mock("../../../components/ui/Icon", () => ({ Icon: () => null }));
jest.mock("../../../components/ui/IconTile", () => ({ IconTile: () => null }));
jest.mock("../../../components/ui/settingsTone", () => ({ useSettingsTone: () => null }));
jest.mock("../../../components/ui", () => ({
  ListRow: require("../../../components/ui/ListRow").ListRow,
  InlineSavedIndicator: () => null,
}));
jest.mock("../components/settingsSwitch", () => ({ settingsSwitchColors: () => ({}) }));

import { SettingsSwitchRow } from "../components/SettingsSwitchRow";

it("does not clamp the description", () => {
  const subtitle =
    "Allow Zizzy and other AI features to send your messages, voice and related account content to OpenAI.";
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(SettingsSwitchRow, {
        icon: "sparkles-outline",
        title: "AI features (OpenAI)",
        subtitle,
        value: false,
        onValueChange: jest.fn(),
      })
    );
  });
  const text = tree.root.find(
    (n) => (n.type as unknown) === "Text" && n.props.children === subtitle
  );
  // 0 is React Native's "no limit".
  expect(text.props.numberOfLines).toBe(0);
});
