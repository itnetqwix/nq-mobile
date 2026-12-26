/**
 * The API refuses to turn authenticator-app two-factor off without a code, so the screen has to be
 * able to ask for one and send it.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  const names = [
    "AppText", "Button", "Card", "EmptyState", "FormField", "GroupedRows", "Icon",
    "ScreenContainer", "SectionHeader", "StaggerIn",
  ];
  return Object.fromEntries(names.map((n) => [n, host(n)]));
});
jest.mock("@/components/ui/ErrorState", () => ({ ErrorState: () => null }), { virtual: true });
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: () => null },
  FadeInDown: { duration: () => undefined },
}));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));
jest.mock("../components/OtpCodeInput", () => ({ OtpCodeInput: () => null }));
jest.mock("../components/settingsSwitch", () => ({ settingsSwitchColors: () => ({}) }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
const mockDisable = jest.fn();
jest.mock("../api/privacyApi", () => ({
  disableTwoFactor: (...a: unknown[]) => mockDisable(...a),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey.includes("status") ? { enabled: true, method: "totp" } : [],
  }),
  useMutation: (o: {
    mutationFn: (v: unknown) => Promise<unknown>;
    onSuccess?: (r: unknown) => void;
    onError?: (e: unknown) => void;
  }) => ({
    mutate: (v: unknown) => void o.mutationFn(v).then(o.onSuccess, o.onError),
    isPending: false,
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Alert } from "react-native";
import { TwoFactorScreen } from "../screens/TwoFactorScreen";

const alert = Alert.alert as unknown as jest.Mock;

it("asks for a code when the server needs one, then sends it", async () => {
  mockDisable
    .mockRejectedValueOnce(
      new Error("Enter an authenticator or recovery code to turn two-factor off.")
    )
    .mockResolvedValue(undefined);
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(React.createElement(TwoFactorScreen));
  });
  const find = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  const turnOff = () => find("Button").find((b) => b.props.label === "twoFactor.disable")!;
  const confirm = async () => {
    await act(async () => turnOff().props.onPress());
    await act(async () => alert.mock.calls[alert.mock.calls.length - 1][2][1].onPress());
  };

  expect(find("FormField")).toHaveLength(0);
  await confirm();
  await act(async () => find("FormField")[0].props.onChangeText("123456"));
  await confirm();
  expect(mockDisable).toHaveBeenLastCalledWith("123456");
});
