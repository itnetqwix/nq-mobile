/** A money-blocked Expert can read why on Wallet, even while the app locks other screens. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { ShellSurfaceScreen } from "../screens/ShellSurfaceScreen";

let mockGate = { softGate: false, moneyBlocked: false };

function mockStub(name: string) {
  const React = require("react");
  return {
    [name]: (props: { children?: unknown }) => React.createElement(name, props, props.children),
  };
}

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../auth/hooks/useGuestMode", () => ({ useGuestMode: () => false }));
jest.mock("../../verification/softGate/TrainerSoftGateContext", () => ({
  SOFT_GATE_ALLOWED_SURFACES: new Set(["settings"]),
  useTrainerSoftGate: () => mockGate,
}));
jest.mock("../../notifications/screens/NotificationsScreen", () => mockStub("NotificationsScreen"));
jest.mock("../../friends/screens/FriendsScreen", () => mockStub("FriendsScreen"));
jest.mock("../screens/ClipsScreen", () => mockStub("ClipsScreen"));
jest.mock("../../clips/screens/MyLibrarySubmissionsScreen", () => mockStub("MyLibrarySubmissionsScreen"));
jest.mock("../screens/EditProfileScreen", () => mockStub("EditProfileScreen"));
jest.mock("../../trainer-profile/screens/ProfessionalProfileScreen", () => mockStub("ProfessionalProfileScreen"));
jest.mock("../screens/GamePlansScreen", () => mockStub("GamePlansScreen"));
jest.mock("../screens/ReportIssueScreen", () => mockStub("ReportIssueScreen"));
jest.mock("../screens/SavedLessonsScreen", () => mockStub("SavedLessonsScreen"));
jest.mock("../screens/GuestSettingsScreen", () => mockStub("GuestSettingsScreen"));
jest.mock("../screens/SettingsScreen", () => mockStub("SettingsScreen"));
jest.mock("../screens/TrainerScheduleScreen", () => mockStub("TrainerScheduleScreen"));
jest.mock("../../wallet/navigation/WalletNavigator", () => mockStub("WalletNavigator"));
jest.mock("../../../navigation/StackSwipeBackShell", () => mockStub("StackSwipeBackShell"));
jest.mock("../../../navigation/ShellNestedBackContext", () => mockStub("ShellNestedBackProvider"));
jest.mock("../../support/SupportChatScreen", () => mockStub("SupportChatScreen"));
jest.mock("../../account-lifecycle/screens/DeleteAccountScreen", () => mockStub("DeleteAccountScreen"));
jest.mock("../../account-lifecycle/screens/HibernateAccountScreen", () => mockStub("HibernateAccountScreen"));
jest.mock("../screens/TrainerReviewsScreen", () => mockStub("TrainerReviewsScreen"));
jest.mock("../../education/screens/EducationScreen", () => mockStub("EducationScreen"));
jest.mock("../screens/TrainerInsightsScreen", () => mockStub("TrainerInsightsScreen"));
jest.mock("../../promo/screens/TrainerPromoCodesScreen", () => mockStub("TrainerPromoCodesScreen"));
jest.mock("../../auth/screens/GuestTabGateScreen", () => mockStub("GuestTabGateScreen"));
jest.mock("../../verification/softGate/SoftGateLockedScreen", () => mockStub("SoftGateLockedScreen"));
jest.mock("../../verification/components/MoneyBlockedNotice", () => mockStub("MoneyBlockedNotice"));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const shown = (surfaceId: string, walletScreen?: string) => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      React.createElement(ShellSurfaceScreen, {
        route: { params: { surfaceId, walletScreen } },
      } as never)
    );
  });
  const names = ["SoftGateLockedScreen", "MoneyBlockedNotice", "WalletNavigator", "TrainerScheduleScreen"];
  const found = names.filter((n) => tree.root.findAll((x) => x.type === (n as never)).length > 0);
  act(() => tree.unmount());
  return found;
};

describe("Expert under review, money blocked", () => {
  beforeEach(() => {
    mockGate = { softGate: true, moneyBlocked: true };
  });

  it("shows the money notice on Wallet and Wallet security, without opening the wallet", () => {
    expect(shown("wallet")).toEqual(["MoneyBlockedNotice"]);
    expect(shown("wallet", "WalletSecurity")).toEqual(["MoneyBlockedNotice"]);
  });

  it("keeps every other screen locked", () => {
    expect(shown("transactions")).toEqual(["SoftGateLockedScreen"]);
    expect(shown("trainerSchedule")).toEqual(["SoftGateLockedScreen"]);
  });
});

it("stays locked when the server does not say money is blocked (current production API)", () => {
  mockGate = { softGate: true, moneyBlocked: false };
  expect(shown("wallet")).toEqual(["SoftGateLockedScreen"]);
});

it("opens the wallet when nothing is gated", () => {
  mockGate = { softGate: false, moneyBlocked: false };
  expect(shown("wallet")).toEqual(["WalletNavigator"]);
});
