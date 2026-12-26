/**
 * Sessions, Chats and Capture follow the server's soft gate: an applied Expert in the grace
 * period may open them, while booking, going online and money stay blocked.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  TrainerSoftGateProvider,
  useTrainerSoftGate,
} from "../../features/verification/softGate/TrainerSoftGateContext";
import { MainTabs } from "../MainTabs";

let mockStatus: Record<string, unknown>;

function mockStub(name: string) {
  return { [name]: require("../../features/auth/__tests__/support/rn").host(name) };
}
function mockPass(name: string) {
  return { [name]: (props: { children?: unknown }) => props.children ?? null };
}

jest.mock("react-native", () => require("../../features/auth/__tests__/support/rn").reactNative());
jest.mock("@react-navigation/bottom-tabs", () => {
  const React = require("react");
  return {
    createBottomTabNavigator: () => ({
      Navigator: (props: { children?: unknown }) => props.children,
      Screen: (props: { name: string; children: (p: object) => unknown }) =>
        React.createElement("Tab", { name: props.name }, props.children({})),
    }),
  };
});
jest.mock("../../api/client", () => ({
  apiClient: { get: jest.fn(async () => ({ data: mockStatus })) },
}));
jest.mock("../../config/apiRoutes", () => ({ API_ROUTES: { verification: { status: "/status" } } }));
jest.mock("../../lib/queryKeys", () => ({ queryKeys: { verification: { status: ["verification"] } } }));
jest.mock("../../features/auth/context/AuthContext", () => ({
  useAuth: () => ({ status: "signedIn", accountType: "Trainer", user: { account_type: "Trainer" } }),
}));
jest.mock("../../features/auth/hooks/useGuestMode", () => ({ useGuestMode: () => false }));
jest.mock("../../features/chats/screens/ChatsScreen", () => mockStub("ChatsScreen"));
jest.mock("../../features/schedule/screens/ScheduleScreen", () => mockStub("ScheduleScreen"));
jest.mock("../CaptureNavigator", () => mockStub("CaptureNavigator"));
jest.mock("../HomeNavigator", () => mockStub("HomeNavigator"));
jest.mock("../../features/bookexpert/screens/BookExpertScreen", () => mockStub("BookExpertScreen"));
jest.mock("../../features/auth/screens/GuestTabGateScreen", () => mockStub("GuestTabGateScreen"));
jest.mock("../../features/verification/softGate/SoftGateLockedScreen", () =>
  mockStub("SoftGateLockedScreen")
);
jest.mock("../TabSwipeShell", () => mockPass("TabSwipeShell"));
jest.mock("../TabBarSceneInset", () => mockPass("TabBarSceneInset"));
jest.mock("../TabBarScrollContext", () => mockPass("TabBarScrollProvider"));
jest.mock("../AnimatedTabIcon", () => ({}));
jest.mock("../AppScreenHeader", () => ({}));
jest.mock("../FloatingTabBar", () => ({}));
jest.mock("../HapticTabBarButton", () => ({}));
jest.mock("../navigateHomeDashboard", () => ({ navigateHomeDashboard: jest.fn() }));
jest.mock("../../lib/user/resolveTraineeTimeZone", () => ({ resolveTraineeTimeZone: () => "UTC" }));
jest.mock("../../theme", () => require("../../features/auth/__tests__/support/rn").theme());
jest.mock("../../i18n", () => ({ __esModule: true, default: { t: (key: string) => key } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const applied = {
  status: "pending",
  review_status: "under_review",
  money_blocked: true,
  submitted_for_review_at: "2026-12-01T00:00:00.000Z",
};

async function open(status: Record<string, unknown>) {
  mockStatus = status;
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  let gate!: ReturnType<typeof useTrainerSoftGate>;
  function Probe() {
    gate = useTrainerSoftGate();
    return null;
  }
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          TrainerSoftGateProvider,
          null,
          React.createElement(MainTabs),
          React.createElement(Probe)
        )
      )
    );
  });
  await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
  const locked = tree.root
    .findAll((n) => n.type === ("Tab" as never))
    .filter((tab) => tab.findAll((n) => n.type === ("SoftGateLockedScreen" as never)).length > 0)
    .map((tab) => tab.props.name);
  act(() => tree.unmount());
  client.clear();
  return { locked, gate };
}

const ALL_THREE = ["Schedule", "Chats", "Capture"];

it("opens Sessions, Chats and Capture for an applied expert in the grace period", async () => {
  const { locked, gate } = await open({ ...applied, soft_gate: false, in_grace_period: true });
  expect(locked).toEqual([]);
  // Booking, going online and money still read these, unchanged.
  expect(gate.softGate).toBe(true);
  expect(gate.moneyBlocked).toBe(true);
});

it("opens them too while changes are requested in the grace period", async () => {
  const { locked } = await open({
    ...applied,
    review_status: "feedback",
    soft_gate: false,
    in_grace_period: true,
  });
  expect(locked).toEqual([]);
});

it.each([
  ["pending without a grace period", { ...applied, soft_gate: true, in_grace_period: false }],
  ["pending on a server that sends no grace field", { ...applied }],
  ["rejected", { status: "rejected", review_status: "rejected", soft_gate: true }],
  [
    "rejected within the grace dates",
    { status: "rejected", review_status: "rejected", soft_gate: false, in_grace_period: true },
  ],
])("keeps them locked when %s", async (_name, status) => {
  expect((await open(status)).locked).toEqual(ALL_THREE);
});

it("locks nothing for a confirmed expert", async () => {
  const { locked, gate } = await open({
    status: "approved",
    review_status: "confirmed",
    soft_gate: false,
    in_grace_period: false,
  });
  expect(locked).toEqual([]);
  expect(gate.softGate).toBe(false);
});
