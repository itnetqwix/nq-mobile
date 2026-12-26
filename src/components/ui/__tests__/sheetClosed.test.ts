/**
 * iOS drops (or freezes on) a modal presented while a Sheet's own modal is still on screen,
 * so a Sheet has to say when its native modal is really gone.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () =>
  require("../../../features/auth/__tests__/support/rn").reactNative({
    PanResponder: { create: () => ({ panHandlers: {} }) },
  })
);
jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { host } = require("../../../features/auth/__tests__/support/rn");
  return {
    __esModule: true,
    default: { View: host("AnimatedView") },
    useSharedValue: (v: unknown) => React.useRef({ value: v }).current,
    useAnimatedStyle: () => ({}),
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    runOnJS: (f: unknown) => f,
    interpolate: () => 0,
    Easing: { in: () => undefined, cubic: undefined },
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../CloseButton", () => ({ CloseButton: () => null }));
jest.mock("../../../theme", () => ({
  ...require("../../../features/auth/__tests__/support/rn").theme(),
  themedShadow: () => ({}),
  useTheme: () => ({ scheme: "light" }),
}));

import { Sheet } from "../Sheet";

const onClose = jest.fn();

function render(props: { visible: boolean; onClosed?: () => void }) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(Sheet, { onClose, ...props }));
  });
  return {
    tree,
    update: (next: typeof props) =>
      act(() => tree.update(React.createElement(Sheet, { onClose, ...next }))),
    modal: () => tree.root.findAll((n) => (n.type as unknown) === "Modal")[0],
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("Sheet onClosed", () => {
  it("fires once the modal reports it is dismissed, not when the sheet is asked to close", () => {
    const onClosed = jest.fn();
    const s = render({ visible: true, onClosed });
    s.update({ visible: false, onClosed });
    expect(s.modal().props.visible).toBe(false);
    expect(onClosed).not.toHaveBeenCalled();
    act(() => s.modal().props.onDismiss());
    act(() => void jest.advanceTimersByTime(5000));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("still fires when the dismiss event never arrives", () => {
    const onClosed = jest.fn();
    const s = render({ visible: true, onClosed });
    s.update({ visible: false, onClosed });
    act(() => void jest.advanceTimersByTime(5000));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("stays quiet for a sheet that was never opened", () => {
    const onClosed = jest.fn();
    render({ visible: false, onClosed });
    act(() => void jest.advanceTimersByTime(5000));
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("leaves a sheet without onClosed unmounting its modal as before", () => {
    const s = render({ visible: true });
    s.update({ visible: false });
    expect(s.modal()).toBeUndefined();
  });
});
