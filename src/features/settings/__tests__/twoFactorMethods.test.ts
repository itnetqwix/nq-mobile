/**
 * Sign-in only ever asks for an authenticator code. The screen must not offer email or text codes,
 * must say so to members who already have them on, and must let them set up an authenticator.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

let mockStatus: { enabled: boolean; method?: string | null };

jest.mock("react-native", () =>
  require("../../auth/__tests__/support/rn").reactNative({ Linking: { openURL: jest.fn(async () => {}) } })
);
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  const names = [
    "AppText", "Button", "Card", "FormField", "GroupedRows", "Icon",
    "ScreenContainer", "SectionHeader", "StaggerIn", "EmptyState", "PressableScale",
  ];
  return Object.fromEntries(names.map((n) => [n, host(n)]));
});
jest.mock("@/components/ui/ErrorState", () => ({ ErrorState: () => null }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: () => null },
  FadeInDown: { duration: () => undefined },
}));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));
jest.mock("../components/OtpCodeInput", () => ({
  OtpCodeInput: require("../../auth/__tests__/support/rn").host("OtpCodeInput"),
}));
const mockBegin = jest.fn(async () => ({ secret: "ABCD1234", otpauthUrl: "otpauth://totp/x" }));
const mockConfirm = jest.fn(async (_code: string) => ({ recoveryCodes: ["aaaa-1111", "bbbb-2222"] }));
jest.mock("../api/privacyApi", () => ({
  beginAuthenticatorSetup: () => mockBegin(),
  confirmAuthenticatorSetup: (code: string) => mockConfirm(code),
  disableTwoFactor: jest.fn(),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey.includes("status") ? mockStatus : [],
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

import { TwoFactorScreen } from "../screens/TwoFactorScreen";

async function render(status: typeof mockStatus) {
  mockStatus = status;
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(React.createElement(TwoFactorScreen));
  });
  const find = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  const button = (key: string) => find("Button").find((b) => b.props.label === key);
  const shown = () => JSON.stringify(tree.toJSON());
  return { find, button, shown };
}

it("offers only the authenticator app, not email or text codes", async () => {
  const { button, shown } = await render({ enabled: false });
  expect(button("twoFactor.setUpAuthenticator")).toBeDefined();
  expect(button("twoFactor.sendCode")).toBeUndefined();
  expect(shown()).not.toContain("twoFactor.chooseMethod");
});

it.each(["email", "sms"])("tells a member on %s codes that sign-in does not ask for them", async (method) => {
  const { button, shown } = await render({ enabled: true, method });
  expect(shown()).toContain("twoFactor.notAskedTitle");
  expect(shown()).not.toContain("twoFactor.activeTitle");
  expect(button("twoFactor.setUpAuthenticator")).toBeDefined();
  expect(button("twoFactor.disable")).toBeDefined();
});

it("shows authenticator protection as active", async () => {
  const { button, shown } = await render({ enabled: true, method: "totp" });
  expect(shown()).toContain("twoFactor.activeTitle");
  expect(shown()).not.toContain("twoFactor.notAskedTitle");
  expect(button("twoFactor.setUpAuthenticator")).toBeUndefined();
});

it("sets up the authenticator and shows the recovery codes", async () => {
  const { find, button, shown } = await render({ enabled: true, method: "email" });
  await act(async () => button("twoFactor.setUpAuthenticator")!.props.onPress());
  expect(mockBegin).toHaveBeenCalled();
  expect(shown()).toContain("ABCD1234");
  await act(async () => find("OtpCodeInput")[0].props.onChange("123456"));
  await act(async () => button("twoFactor.verify")!.props.onPress());
  expect(mockConfirm).toHaveBeenCalledWith("123456");
  expect(shown()).toContain("aaaa-1111");
  await act(async () => button("twoFactor.recoverySaved")!.props.onPress());
  expect(shown()).not.toContain("aaaa-1111");
});
