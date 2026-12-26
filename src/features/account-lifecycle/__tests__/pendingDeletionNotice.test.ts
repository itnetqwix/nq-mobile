/** Signing in must not hide that the account is about to be deleted. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockGetState = jest.fn();
const mockCancel = jest.fn();

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return { Banner: host("Banner") };
});
jest.mock("../../auth/api/accountDeletionApi", () => ({
  getLifecycleState: () => mockGetState(),
  cancelPendingDeletion: () => mockCancel(),
}));
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ status: "signedIn" }) }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { PendingDeletionNotice } from "../components/PendingDeletionNotice";

const clients: QueryClient[] = [];

async function settle() {
  for (let i = 0; i < 4; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
}

async function render(): Promise<ReactTestRenderer> {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  clients.push(client);
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(QueryClientProvider, { client }, React.createElement(PendingDeletionNotice))
    );
  });
  await settle();
  return tree;
}

const banner = (tree: ReactTestRenderer) =>
  tree.root.findAll((n) => String(n.type) === "Banner")[0]?.props as
    | { title: string; description: string; action: { label: string; onPress: () => void } }
    | undefined;

beforeEach(() => jest.resetAllMocks());
afterAll(() => clients.forEach((c) => c.clear()));

it("says the account is due for deletion and keeps it on request", async () => {
  mockGetState.mockResolvedValueOnce({ pendingDeletion: true, restoreDeadline: "2027-01-09T00:00:00Z" });
  mockGetState.mockResolvedValue({ pendingDeletion: false });
  mockCancel.mockResolvedValue(undefined);
  const tree = await render();
  expect(banner(tree)?.title).toBe("deleteAccount.pendingTitle");
  expect(banner(tree)?.description).toBe("deleteAccount.pendingBody");
  expect(banner(tree)?.action.label).toBe("deleteAccount.cancelDeletion");

  act(() => banner(tree)!.action.onPress());
  await settle();
  expect(mockCancel).toHaveBeenCalledTimes(1);
  expect(banner(tree)).toBeUndefined();
});

it("keeps the notice and says why when keeping the account fails", async () => {
  mockGetState.mockResolvedValue({ pendingDeletion: true, restoreDeadline: null });
  mockCancel.mockRejectedValue(new Error("Restore window has passed"));
  const tree = await render();
  act(() => banner(tree)!.action.onPress());
  await settle();
  expect(banner(tree)?.description).toBe("Restore window has passed");
});

it.each([
  ["nothing is scheduled", () => mockGetState.mockResolvedValue({ pendingDeletion: false })],
  ["the server cannot say", () => mockGetState.mockRejectedValue(new Error("404"))],
])("shows nothing when %s", async (_what, arrange) => {
  arrange();
  expect((await render()).toJSON()).toBeNull();
});
