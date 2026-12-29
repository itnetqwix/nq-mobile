import React from "react";
import TestRenderer, { act } from "react-test-renderer";

/**
 * A screen with a header starts below it, but KeyboardAvoidingView measures itself relative to
 * that screen. Unless it is told the header's height, a pinned footer stays that far behind the
 * keyboard ("Send verification code" on Delete account).
 */

jest.mock("react-native", () => require("../../../features/auth/__tests__/support/rn").reactNative());
jest.mock("@react-navigation/native", () => {
  const navigation = { getState: () => undefined, getParent: () => undefined };
  return { useNavigation: () => navigation };
});
jest.mock("@react-navigation/elements", () => ({
  HeaderHeightContext: require("react").createContext(undefined),
}));
jest.mock("react-native-safe-area-context", () => {
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets };
});
jest.mock("../../../lib/keyboard", () => ({
  computeScrollKeyboardPadding: () => 0,
  keyboardAvoidingBehavior: () => "padding",
  keyboardScrollExtraInset: () => 0,
  useKeyboardSheetInsets: () => ({ keyboardOpen: false, keyboardHeight: 0 }),
}));
jest.mock("../../../lib/refresh/useMorphRefreshBundle", () => ({ useMorphRefreshBundle: () => ({}) }));
jest.mock("../../../theme", () => require("../../../features/auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/useFloatingTabBarBottomInset", () => ({
  useFloatingTabBarBottomInset: () => 0,
}));
jest.mock("../../../navigation/TabBarScrollContext", () => ({ useTabBarOverlayInset: () => null }));
jest.mock("../MorphRefreshHeader", () => ({ MorphRefreshHeader: () => null }));

import { HeaderHeightContext } from "@react-navigation/elements";
import { KeyboardAwareScrollScreen } from "../KeyboardAwareScrollScreen";
import { ScreenContainer } from "../ScreenContainer";

const footer = React.createElement("Footer");

function keyboardOffset(
  props: object,
  headerHeight?: number,
  Component: React.ComponentType<any> = ScreenContainer
): unknown {
  const screen = React.createElement(Component, props);
  const tree =
    headerHeight === undefined
      ? screen
      : React.createElement(HeaderHeightContext.Provider, { value: headerHeight }, screen);
  let root!: TestRenderer.ReactTestRenderer;
  act(() => {
    root = TestRenderer.create(tree);
  });
  return root.root.findByType("KeyboardAvoidingView" as never).props.keyboardVerticalOffset;
}

describe("ScreenContainer pinned footer and the keyboard", () => {
  it("lifts the footer by the header's height as well", () => {
    expect(keyboardOffset({ footer }, 103)).toBe(103);
  });

  it("adds nothing on a screen without a header", () => {
    expect(keyboardOffset({ footer })).toBe(0);
  });

  it("leaves screens without a pinned footer as they were", () => {
    expect(keyboardOffset({}, 103)).toBe(0);
  });
});

describe("KeyboardAwareScrollScreen pinned footer and the keyboard", () => {
  const offset = (props: object, headerHeight?: number) =>
    keyboardOffset(props, headerHeight, KeyboardAwareScrollScreen);

  it("lifts the footer by the header's height as well", () => {
    expect(offset({ footer }, 103)).toBe(103);
  });

  it("adds nothing on a screen without a header", () => {
    expect(offset({ footer })).toBe(0);
  });

  it("leaves screens without a pinned footer as they were", () => {
    expect(offset({}, 103)).toBe(0);
  });

  it("keeps the offset a caller passes, zero included", () => {
    expect(offset({ footer, keyboardVerticalOffset: 115 }, 103)).toBe(115);
    expect(offset({ footer, keyboardVerticalOffset: 0 }, 103)).toBe(0);
  });
});
