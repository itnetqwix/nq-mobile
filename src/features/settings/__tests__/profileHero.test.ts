/** Name and email get the full width beside the photo; the edit pill sits under them, not beside. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("View") },
  FadeInDown: { duration: () => undefined },
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return { Avatar: host("Avatar"), Icon: () => null, PressableScale: host("Pressable") };
});
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../components/settingsStyles", () => ({ useSettingsStyles: () => ({ heroText: "heroText" }) }));

import { SettingsProfileHero } from "../components/SettingsProfileHero";

it("stacks the edit pill under the name and email", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(SettingsProfileHero, {
        name: "Erin Enthusiast",
        email: "enthusiast@qa.test",
        user: {},
        walletBalance: 0,
        pointsBalance: 0,
        onEditProfile: jest.fn(),
        onOpenWallet: jest.fn(),
        onOpenPoints: jest.fn(),
      })
    );
  });
  const column = tree.root.find(
    (n) => (n.type as unknown) === "View" && n.props.style === "heroText"
  );
  const texts = column
    .findAll((n) => (n.type as unknown) === "Text")
    .map((n) => [n.props.children].flat().join(""));
  expect(texts).toEqual(["Erin Enthusiast", "enthusiast@qa.test", "settings.editProfile"]);
});
