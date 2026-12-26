import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let accountType = "Trainee";
let reviewStatus: string | null = "under_review";

jest.mock("react-native", () =>
  require("../../auth/__tests__/support/rn").reactNative({ Linking: { openURL: jest.fn(async () => {}) } })
);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: require("../../auth/__tests__/support/rn").host("SafeAreaView"),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("@/components/ui", () => require("../../auth/__tests__/support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => require("../../auth/__tests__/support/rn").uiKit());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/haptics", () => ({ haptics: { select: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: String }));
jest.mock("../../auth/context/AuthContext", () => ({
  useAuth: () => ({ user: {}, accountType, refreshUser: jest.fn() }),
}));
jest.mock("../../auth/components/AuthEscapeLink", () => ({
  AuthEscapeLink: require("../../auth/__tests__/support/rn").host("AuthEscapeLink"),
}));
jest.mock("../../clips/api/clipsApi", () => ({ reapplyAccount: jest.fn() }));
jest.mock("../../account-lifecycle/components/PendingDeletionNotice", () => ({
  PendingDeletionNotice: require("../../auth/__tests__/support/rn").host("PendingDeletionNotice"),
}));
jest.mock("../verificationApi", () => ({
  getVerificationStatus: jest.fn(async () => ({ status: "pending" })),
}));

import { Linking } from "react-native";
import { AccountRejectedScreen } from "../screens/AccountRejectedScreen";
import { PendingReviewScreen } from "../screens/PendingReviewScreen";
import { expertApplicationCopy } from "../softGate/expertApplicationCopy";

// The review screen polls; unmounting stops its timer so jest can exit.
const mounted: ReactTestRenderer[] = [];
afterEach(() => {
  act(() => mounted.splice(0).forEach((t) => t.unmount()));
});

function mount(element: React.ReactElement) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  mounted.push(tree);
  const all = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  const hasText = (s: string) => all("Text").some((n) => String(n.props.children).includes(s));
  return { all, hasText };
}

describe("account not approved", () => {
  it("offers a way out and a way to reach support", () => {
    const s = mount(React.createElement(AccountRejectedScreen, { onReapplied: jest.fn() }));
    expect(s.all("AuthEscapeLink")).toHaveLength(1);
    const support = s
      .all("Pressable")
      .find((p) => p.findAll((n) => String(n.props.children) === "verification.contactSupport").length);
    act(() => support!.props.onPress());
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining("mailto:support@netqwix.com"));
  });
});

describe("under review", () => {
  it.each([
    ["Trainee", "pendingReview.stepApprovedHintLearner"],
    ["Trainer", "pendingReview.stepApprovedHint"],
  ])("tells a %s what approval unlocks", (type, key) => {
    accountType = type;
    const s = mount(React.createElement(PendingReviewScreen, { onApproved: jest.fn() }));
    expect(s.all("Text").map((n) => String(n.props.children))).toContain(key);
  });
});

describe("expert home while held back", () => {
  it("does not call a rejected application 'in review'", () => {
    const rejected = expertApplicationCopy("rejected");
    expect(rejected.status).toBe("softGate.applicationRejected");
    expect(rejected.hint).toBe("softGate.applicationRejectedHint");
    expect(rejected.footer).toBe("softGate.lockedAfterRejection");
  });

  it("asks for updates when the team asked for them", () => {
    expect(expertApplicationCopy("feedback").status).toBe("softGate.updatesRequested");
  });

  it("keeps the review wording otherwise", () => {
    expect(expertApplicationCopy(reviewStatus).status).toBe("softGate.reviewInProgress");
  });
});

it.each([
  ["an application under review", PendingReviewScreen],
  ["a rejected application", AccountRejectedScreen],
])("also tells %s about a scheduled deletion", (_what, Screen) => {
  const { all } = mount(React.createElement(Screen as React.ComponentType<any>, { onApproved: jest.fn(), onReapplied: jest.fn() }));
  expect(all("PendingDeletionNotice")).toHaveLength(1);
});
