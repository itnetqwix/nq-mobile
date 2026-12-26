/** Android modal windows do not resize for the keyboard, so the wrapper has to pad for it. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockPlatform = { OS: "android" };
const mockListeners: Record<string, (e?: unknown) => void> = {};
jest.mock("react-native", () => {
  const React = require("react");
  const host = (name: string) =>
    React.forwardRef((props: { children?: unknown }, ref: unknown) =>
      React.createElement(name, { ...props, ref }, props.children)
    );
  return {
    Platform: mockPlatform,
    View: host("View"),
    KeyboardAvoidingView: host("KeyboardAvoidingView"),
    Keyboard: {
      addListener: (event: string, listener: (e?: unknown) => void) => {
        mockListeners[event] = listener;
        return { remove: () => delete mockListeners[event] };
      },
    },
  };
});

import { KeyboardLiftView } from "../KeyboardLiftView";

let tree!: ReactTestRenderer;
function render(style: Record<string, number> = { flex: 1 }) {
  act(() => {
    tree = create(React.createElement(KeyboardLiftView, { style }), {
      // The wrapper fills a 2400px tall window.
      createNodeMock: () => ({
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(0, 0, 1080, 2400),
      }),
    });
  });
}
const bottomPadding = () => {
  const root = tree.root.find((n) => (n.type as unknown) === "View");
  return Object.assign({}, ...[root.props.style].flat()).paddingBottom ?? 0;
};

beforeEach(() => {
  mockPlatform.OS = "android";
});
afterEach(() => act(() => tree.unmount()));

it("pads an Android modal by the height the keyboard covers, and drops it when hidden", () => {
  render();
  expect(bottomPadding()).toBe(0);
  act(() => mockListeners.keyboardDidShow?.({ endCoordinates: { screenY: 1475 } }));
  expect(bottomPadding()).toBe(925);
  act(() => mockListeners.keyboardDidHide?.());
  expect(bottomPadding()).toBe(0);
});

it("keeps the screen's own bottom padding while the keyboard is closed", () => {
  render({ flex: 1, paddingBottom: 48 });
  expect(bottomPadding()).toBe(48);
  act(() => mockListeners.keyboardDidShow?.({ endCoordinates: { screenY: 1475 } }));
  expect(bottomPadding()).toBe(925);
  act(() => mockListeners.keyboardDidHide?.());
  expect(bottomPadding()).toBe(48);
});

it("leaves iOS on KeyboardAvoidingView padding", () => {
  mockPlatform.OS = "ios";
  render();
  const avoider = tree.root.find((n) => (n.type as unknown) === "KeyboardAvoidingView");
  expect(avoider.props.behavior).toBe("padding");
});
