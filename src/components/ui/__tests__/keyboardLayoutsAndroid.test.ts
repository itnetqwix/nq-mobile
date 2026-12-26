/**
 * Edge-to-edge Android never shrinks the window for the keyboard, so every shared layout with
 * an input at the bottom has to pad for it (chat composer, form footers).
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockKeyboard = { open: false };
const mockListeners: Record<string, ((e?: unknown) => void)[]> = {};
jest.mock("react-native", () => {
  const React = require("react");
  const { reactNative } = require("../../../features/auth/__tests__/support/rn");
  const view = React.forwardRef((props: { children?: unknown }, ref: unknown) =>
    React.createElement("View", { ...props, ref }, props.children)
  );
  return reactNative({
    View: view,
    TouchableWithoutFeedback: view,
    Platform: { OS: "android", select: (m: Record<string, unknown>) => m.android ?? m.default },
    Keyboard: {
      dismiss: jest.fn(),
      addListener: (event: string, listener: (e?: unknown) => void) => {
        (mockListeners[event] ??= []).push(listener);
        return { remove: jest.fn() };
      },
    },
  });
});
jest.mock("@react-navigation/native", () => {
  const navigation = { getState: () => undefined, getParent: () => undefined };
  return { useNavigation: () => navigation };
});
jest.mock("@react-navigation/elements", () => ({
  HeaderHeightContext: require("react").createContext(undefined),
}));
jest.mock("react-native-safe-area-context", () => {
  const insets = { top: 0, bottom: 48, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets };
});
jest.mock("../../../lib/keyboard", () => ({
  computeScrollKeyboardPadding: () => 0,
  keyboardAvoidingBehavior: () => undefined, // what Android got
  keyboardScrollExtraInset: () => 0,
  useKeyboardSheetInsets: () => ({ keyboardOpen: mockKeyboard.open, keyboardHeight: 0 }),
}));
jest.mock("../../../lib/refresh/useMorphRefreshBundle", () => ({ useMorphRefreshBundle: () => ({}) }));
jest.mock("../../../theme", () => require("../../../features/auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/useFloatingTabBarBottomInset", () => ({
  useFloatingTabBarBottomInset: () => 0,
}));
jest.mock("../../../navigation/TabBarScrollContext", () => ({ useTabBarOverlayInset: () => null }));
jest.mock("../MorphRefreshHeader", () => ({ MorphRefreshHeader: () => null }));

import { KeyboardStickyComposerLayout } from "../KeyboardStickyComposerLayout";
import { KeyboardAwareScrollScreen } from "../KeyboardAwareScrollScreen";
import { ScreenContainer } from "../ScreenContainer";

const footer = React.createElement("Footer");
let tree!: ReactTestRenderer;
afterEach(() => {
  act(() => tree.unmount());
  Object.keys(mockListeners).forEach((key) => delete mockListeners[key]);
});

it.each([
  ["chat composer layout", React.createElement(KeyboardStickyComposerLayout, { composer: footer, children: null })],
  ["keyboard-aware form screen", React.createElement(KeyboardAwareScrollScreen, { footer, children: null })],
  ["screen container", React.createElement(ScreenContainer, { footer, children: null })],
])("%s lifts its bottom bar above the keyboard", (_name, element) => {
  act(() => {
    tree = create(element, {
      createNodeMock: () => ({
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(0, 0, 1080, 2400),
      }),
    });
  });
  act(() => mockListeners.keyboardDidShow?.forEach((l) => l({ endCoordinates: { screenY: 1475 } })));
  const lifted = tree.root.findAll(
    (n) =>
      (n.type as unknown) === "View" &&
      Object.assign({}, ...[n.props.style].flat(2)).paddingBottom === 925
  );
  expect(lifted).toHaveLength(1);
});

it.each([
  ["chat composer layout", () => React.createElement(KeyboardStickyComposerLayout, { composer: footer, children: null })],
  ["screen container", () => React.createElement(ScreenContainer, { footer, children: null })],
])("%s drops the home-bar gap under its bottom bar while typing", (_name, element) => {
  const gapUnderBar = () => {
    const bar = tree.root.find((n) => (n.type as unknown) === "Footer").parent!;
    let node = bar;
    while ((node.type as unknown) !== "View") node = node.parent!;
    return Object.assign({}, ...[node.props.style].flat(2)).paddingBottom;
  };
  mockKeyboard.open = false;
  act(() => void (tree = create(element())));
  expect(gapUnderBar()).toBeGreaterThanOrEqual(48);
  mockKeyboard.open = true;
  act(() => tree.update(element()));
  expect(gapUnderBar()).toBeLessThan(48);
  mockKeyboard.open = false;
});

it("leaves the composer layout unpadded when the host moves the panel itself", () => {
  act(() => {
    tree = create(
      React.createElement(KeyboardStickyComposerLayout, { composer: footer, children: null, avoidKeyboard: false }),
      {
        createNodeMock: () => ({
          measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 1080, 2400),
        }),
      }
    );
  });
  act(() => mockListeners.keyboardDidShow?.forEach((l) => l({ endCoordinates: { screenY: 1475 } })));
  expect(
    tree.root.findAll((n) => (n.type as unknown) === "View" && Object.assign({}, ...[n.props.style].flat(2)).paddingBottom === 925)
  ).toHaveLength(0);
});
