/** The in-call assistant panel is only a third of the screen, so it moves above the keyboard whole. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockListeners: Record<string, (e?: unknown) => void> = {};
jest.mock("react-native", () =>
  require("../../auth/__tests__/support/rn").reactNative({
    Platform: { OS: "android", select: (m: Record<string, unknown>) => m.android ?? m.default },
    Keyboard: {
      addListener: (event: string, listener: (e?: unknown) => void) => {
        mockListeners[event] = listener;
        return { remove: () => delete mockListeners[event] };
      },
    },
  })
);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ status: "signedIn" }) }));
jest.mock("../../verification/softGate/TrainerSoftGateContext", () => ({
  useTrainerSoftGate: () => ({ softGate: false }),
}));
jest.mock("../../../navigation/tabBarInsets", () => ({ floatingTabBarBottomInset: () => 0 }));
jest.mock("../../../navigation/navigationRef", () => ({ navigationRef: { isReady: () => false } }));
jest.mock("../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../calling/meetingTheme", () => ({ meetingTheme: {} }));
jest.mock("../AIFloatingButton", () => ({ __esModule: true, default: () => null }));
jest.mock("../AIAssistantScreen", () => ({
  __esModule: true,
  default: require("../../auth/__tests__/support/rn").host("Assistant"),
}));
jest.mock("../aiActions", () => ({ runAiAction: jest.fn() }));
jest.mock("../zizzyPreference", () => ({
  hydrateZizzyHidden: async () => false,
  writeZizzyHiddenToStorage: jest.fn(),
}));

import { ZizzyHost } from "../ZizzyHost";
import { useZizzyStore } from "../zizzyStore";

it("lifts the whole call panel above the keyboard and keeps its height", async () => {
  useZizzyStore.getState().setOpen(true);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(React.createElement(ZizzyHost, { host: "meeting", screenId: "live-lesson" }), {
      // The host fills a 2400px tall window.
      createNodeMock: () => ({
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(0, 0, 1080, 2400),
      }),
    });
  });
  const panel = () => {
    const assistant = tree.root.find((n) => (n.type as unknown) === "Assistant");
    let node = assistant.parent!;
    while ((node.type as unknown) !== "View") node = node.parent!;
    return Object.assign({}, ...[node.props.style].flat());
  };
  const resting = panel().bottom;
  act(() => mockListeners.keyboardDidShow?.({ endCoordinates: { screenY: 1475 } }));
  expect(panel()).toMatchObject({ bottom: 933, height: "34%" });
  act(() => mockListeners.keyboardDidHide?.());
  expect(panel().bottom).toBe(resting);
  act(() => tree.unmount());
});
