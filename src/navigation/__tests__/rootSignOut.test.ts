/**
 * The signed-in and signed-out roots share the route name "Main". Unless the route is keyed by
 * auth state, React Navigation hands the drawer's state to the sign-in stack, which crashed
 * sign-out ("Cannot read properties of undefined (reading 'filter')").
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let auth: { status: string; accountType: string | null; user: unknown };
let mockNavigatorMounts = 0;
let mockIntroDone = true;
let mockRouteParams: { screen?: string } | undefined;

jest.mock("@react-navigation/native-stack", () => {
  const React = require("react");
  const { host } = require("../../features/auth/__tests__/support/rn");
  return {
    createNativeStackNavigator: () => ({
      Navigator: function Navigator(props: { children: unknown }) {
        React.useEffect(() => {
          mockNavigatorMounts += 1;
        }, []);
        return React.createElement("Navigator", null, props.children);
      },
      Screen: host("Screen"),
      Group: ({ children }: { children: unknown }) => React.createElement(React.Fragment, null, children),
    }),
  };
});
jest.mock("../../config/env", () => ({ GUEST_BROWSE_ENABLED: false }));
jest.mock("@react-navigation/native", () => ({ useRoute: () => ({ params: mockRouteParams }) }));
jest.mock("../../components/splash", () => ({ BrandBootScreen: () => null }));
jest.mock("../../components/ui/FeedbackToastHost", () => ({ FeedbackToastHost: () => null }));
jest.mock("../../components/ui/ResultPopupHost", () => ({ ResultPopupHost: () => null }));
jest.mock("../../features/auth/components/AppUnlockGate", () => ({ AppUnlockGate: () => null }));
jest.mock("../../features/auth/context/AuthContext", () => ({
  useAuth: () => ({ ...auth, refreshUser: jest.fn() }),
}));
jest.mock("../OnboardingNavigator", () => ({ OnboardingNavigator: () => null }));
jest.mock("../TrainerProfileSetupNavigator", () => ({ TrainerProfileSetupNavigator: () => null }));
jest.mock("../AuthNavigator", () => ({
  AuthNavigator: () => require("react").createElement("AuthFlow"),
}));
jest.mock("../DashboardDrawerShell", () => ({ DashboardDrawerShell: () => null }));
jest.mock("../navigationRef", () => ({ navigationRef: { isReady: () => false, resetRoot: jest.fn() } }));
jest.mock("../stackTransitions", () => ({
  rootFadeModalScreenOptions: () => ({}),
  rootModalScreenOptions: () => ({}),
  rootPushScreenOptions: () => ({}),
}));
jest.mock("../../features/trainer-profile/lib/trainerProfileSetup", () => ({
  needsTrainerProfileSetup: () => false,
}));
jest.mock("../../features/verification/hooks/useTrainerVerificationGate", () => ({
  useTrainerVerificationGate: () => ({ required: false, refetchVerificationGate: jest.fn() }),
}));
jest.mock("../../features/verification/softGate/TrainerSoftGateContext", () => ({
  useTrainerSoftGate: () => ({ softGate: false, loading: false, refetch: jest.fn() }),
}));
jest.mock("../../features/verification/screens/AccountRejectedScreen", () => ({
  AccountRejectedScreen: () => null,
}));
jest.mock("../../features/verification/screens/PendingReviewScreen", () => ({
  PendingReviewScreen: () => null,
}));
jest.mock("../../features/instant-lesson/InstantLessonStatusBanner", () => ({
  InstantLessonStatusBanner: () => null,
}));
jest.mock("../../features/instant-lesson/InstantLessonTraineeModal", () => ({
  InstantLessonTraineeModal: () => null,
}));
jest.mock("../../features/instant-lesson/InstantLessonTrainerModal", () => ({
  InstantLessonTrainerModal: () => null,
}));
jest.mock("../../features/calling/screens/MeetingRouter", () => ({ MeetingRouter: () => null }));
jest.mock("../../features/notifications/NotificationToast", () => ({ NotificationToast: () => null }));
jest.mock("../../features/onboarding/tour", () => ({ SpotlightTourOverlay: () => null }));
jest.mock("../../features/onboarding/welcome", () => ({ WelcomeScreen: () => null }));
jest.mock("../../features/intro-onboarding", () => ({
  IntroOnboardingScreen: () => require("react").createElement("Intro"),
  getIntroOnboardingCompleteSync: () => mockIntroDone,
  isIntroOnboardingComplete: async () => true,
  setIntroOnboardingComplete: async () => {},
}));
jest.mock("../../features/system-states/screens/SystemStateScreen", () => ({
  SystemStateScreen: () => null,
}));
jest.mock("../../features/ai/AIAssistantRouteScreen", () => ({ AIAssistantRouteScreen: () => null }));

import { RootNavigator } from "../RootNavigator";

function screens(tree: ReactTestRenderer) {
  return tree.root.findAll((n) => (n.type as unknown) === "Screen").map((n) => n.props);
}

it("gives the root screens new route keys when the auth state flips", () => {
  auth = { status: "signedIn", accountType: "Trainee", user: {} };
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(RootNavigator));
  });
  const signedIn = screens(tree);
  auth = { status: "signedOut", accountType: null, user: null };
  act(() => tree.update(React.createElement(RootNavigator)));
  const signedOut = screens(tree);

  const key = (list: typeof signedIn, name: string) => list.find((s) => s.name === name)!.navigationKey;
  for (const name of ["Main", "Auth", "SystemState"]) {
    expect(key(signedIn, name)).toBeTruthy();
    expect(key(signedOut, name)).not.toBe(key(signedIn, name));
  }
  // Remounting the navigator itself keeps the old state in the container: the bug.
  expect(mockNavigatorMounts).toBe(1);
});

it.each([
  [undefined, "Intro"],
  [{ screen: "Login" }, "Intro"],
  [{ screen: "SignUp" }, "AuthFlow"],
])("on a first launch asked for %o shows %s", (params, shown) => {
  auth = { status: "signedOut", accountType: null, user: null };
  mockIntroDone = false;
  mockRouteParams = params;
  let root!: ReactTestRenderer;
  act(() => {
    root = create(React.createElement(RootNavigator));
  });
  const Main = screens(root).find((s) => s.name === "Main")!.component as React.ComponentType;
  let entry!: ReactTestRenderer;
  act(() => {
    entry = create(React.createElement(Main));
  });
  expect(entry.root.findAll((n) => (n.type as unknown) === shown)).toHaveLength(1);
});
