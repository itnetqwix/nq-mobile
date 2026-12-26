/** Deleting or pausing the account ends the session on the server: that is not an expiry. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Keyboard } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isSessionEndExpected } from "../../../lib/auth/authSessionGuard";
import {
  confirmAccountDeletionOtp,
  confirmHibernateOtp,
  startAccountDeletion,
  startHibernate,
} from "../../auth/api/accountDeletionApi";
import { DeleteAccountScreen } from "../screens/DeleteAccountScreen";
import { HibernateAccountScreen } from "../screens/HibernateAccountScreen";

const mockSignOut = jest.fn(async () => {});
const mockListeners: Record<string, () => void> = {};

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@react-navigation/native", () => {
  const navigation = {
    addListener: (name: string, fn: () => void) => {
      mockListeners[name] = fn;
      return () => delete mockListeners[name];
    },
  };
  return { useNavigation: () => navigation };
});
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: false,
});
jest.mock("../../../components/ui", () => {
  const React = require("react");
  const { host, uiKit } = require("../../auth/__tests__/support/rn");
  return {
    ...uiKit(),
    Chip: host("Chip"),
    ConfirmSheet: host("ConfirmSheet"),
    ListRow: host("ListRow"),
    ScreenLoadingState: host("ScreenLoadingState"),
    ScreenContainer: (props: { children?: unknown; footer?: unknown }) =>
      React.createElement("ScreenContainer", null, props.children, props.footer),
  };
});
jest.mock("../components/LifecycleLayout", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return {
    ChannelPicker: host("ChannelPicker"),
    CodeActions: host("CodeActions"),
    CodeField: host("CodeField"),
    FactList: host("FactList"),
    LifecycleHero: host("LifecycleHero"),
    LifecycleSection: host("LifecycleSection"),
    Timeline: host("Timeline"),
  };
});
jest.mock("../../../lib/haptics", () => ({ haptics: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "failed" }));
jest.mock("../../../navigation/openShellSurface", () => ({ openShellSurface: jest.fn() }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../auth/api/accountDeletionApi", () => ({
  getLifecycleState: jest.fn(async () => ({ requiresPassword: false })),
  startAccountDeletion: jest.fn(async () => ({ target: "a@b.c" })),
  confirmAccountDeletionOtp: jest.fn(),
  cancelPendingDeletion: jest.fn(),
  startHibernate: jest.fn(async () => ({ target: "a@b.c" })),
  confirmHibernateOtp: jest.fn(),
}));
jest.mock("../../auth/api/wakeUpApi", () => ({
  requestWakeUpCode: jest.fn(),
  submitWakeUpCode: jest.fn(),
}));
jest.mock("../../auth/context/AuthContext", () => ({
  // A new function on every render, as a context value may be.
  useAuth: () => ({ signOut: () => mockSignOut(), user: { email: "a@b.c" } }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const client = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity, retry: false }, mutations: { gcTime: Infinity } },
});
afterAll(() => client.clear());

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const deferred = () => {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const find = (tree: TestRenderer.ReactTestRenderer, type: string, label?: string) =>
  tree.root.find((n) => n.type === (type as never) && (!label || n.props.label === label));

let tree: TestRenderer.ReactTestRenderer | null = null;
beforeEach(() => {
  jest.clearAllMocks();
  client.clear();
});
afterEach(async () => {
  if (tree) act(() => tree!.unmount());
  tree = null;
  await settle();
  // Nothing may stay held for the next person who signs in.
  expect(isSessionEndExpected()).toBe(false);
});

async function mount(Screen: React.ComponentType) {
  act(() => {
    tree = TestRenderer.create(
      React.createElement(QueryClientProvider, { client }, React.createElement(Screen))
    );
  });
  await settle();
  return tree!;
}

async function sendCode(t: TestRenderer.ReactTestRenderer) {
  act(() => find(t, "Button", "accountLifecycle.sendCode").props.onPress());
  await settle();
  act(() => find(t, "CodeField").props.onChange("123456"));
}

const flows = [
  {
    name: "delete",
    Screen: DeleteAccountScreen,
    confirm: confirmAccountDeletionOtp as jest.Mock,
    start: startAccountDeletion as jest.Mock,
    result: { restoreWindowDays: 15 },
    press: (t: TestRenderer.ReactTestRenderer) => find(t, "ConfirmSheet").props.onConfirm(),
  },
  {
    name: "pause",
    Screen: HibernateAccountScreen,
    confirm: confirmHibernateOtp as jest.Mock,
    start: startHibernate as jest.Mock,
    result: {},
    press: (t: TestRenderer.ReactTestRenderer) => find(t, "Button", "hibernate.confirm").props.onPress(),
  },
];

describe.each(flows)("$name account", (flow) => {
  async function upToConfirm() {
    const request = deferred();
    flow.confirm.mockReturnValue(request.promise);
    const t = await mount(flow.Screen);
    await sendCode(t);
    act(() => flow.press(t));
    await settle();
    return { t, request };
  }

  it("holds off the expired-session screen until Sign out is done", async () => {
    const { t, request } = await upToConfirm();
    expect(isSessionEndExpected()).toBe(true);

    request.resolve(flow.result);
    await settle();
    expect(isSessionEndExpected()).toBe(true);
    expect(mockSignOut).not.toHaveBeenCalled();

    act(() => find(t, "Button", "accountLifecycle.signOut").props.onPress());
    await settle();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(isSessionEndExpected()).toBe(false);
  });

  it("releases the hold when the code is refused", async () => {
    const { request } = await upToConfirm();
    request.reject(new Error("bad code"));
    await settle();
    expect(isSessionEndExpected()).toBe(false);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("signs out when the person leaves the success screen another way", async () => {
    const { request } = await upToConfirm();
    request.resolve(flow.result);
    await settle();
    act(() => mockListeners.blur?.());
    await settle();
    act(() => tree!.unmount());
    tree = null;
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("signs out when the screen closed before the server answered", async () => {
    const { request } = await upToConfirm();
    act(() => tree!.unmount());
    tree = null;
    request.resolve(flow.result);
    await settle();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("closes the keyboard before asking for the code", async () => {
    const t = await mount(flow.Screen);
    await sendCode(t);
    const dismiss = Keyboard.dismiss as jest.Mock;
    expect(dismiss).toHaveBeenCalled();
    expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(flow.start.mock.invocationCallOrder[0]);
  });
});
