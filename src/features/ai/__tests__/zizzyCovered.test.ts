/** A screen whose own button sits under the floating assistant can ask it to step aside. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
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
jest.mock("../AIFloatingButton", () => ({
  __esModule: true,
  default: require("../../auth/__tests__/support/rn").host("Fab"),
}));
jest.mock("../AIAssistantScreen", () => ({ __esModule: true, default: () => null }));
jest.mock("../aiActions", () => ({ runAiAction: jest.fn() }));
jest.mock("../zizzyPreference", () => ({
  hydrateZizzyHidden: async () => false,
  writeZizzyHiddenToStorage: jest.fn(),
}));

import { ZizzyHost } from "../ZizzyHost";
import { useZizzyStore } from "../zizzyStore";

it("hides the floating button while a screen covers that corner", async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(React.createElement(ZizzyHost, { host: "global" }));
  });
  const fabs = () => tree.root.findAll((n) => (n.type as unknown) === "Fab");
  expect(fabs()).toHaveLength(1);
  act(() => useZizzyStore.getState().setCovered("welcome", true));
  expect(fabs()).toHaveLength(0);
  act(() => useZizzyStore.getState().setCovered("welcome", false));
  expect(fabs()).toHaveLength(1);
});
