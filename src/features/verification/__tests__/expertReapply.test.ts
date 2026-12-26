/** A rejected expert can send the application in again from the card on Home. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let mockGate: Record<string, unknown>;
const mockReapply = jest.fn();
const mockRefreshUser = jest.fn(async () => undefined);

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return { Button: host("Button"), Icon: () => null };
});
jest.mock("../../../navigation/openShellSurface", () => ({ openShellSurface: jest.fn() }));
jest.mock("../../onboarding/components/ProfileCompletionPill", () => ({ ProfileCompletionPill: () => null }));
jest.mock("../verificationApi", () => ({ notifyAdminResubmit: jest.fn() }));
jest.mock("../softGate/TrainerSoftGateContext", () => ({ useTrainerSoftGate: () => mockGate }));
jest.mock("../../clips/api/clipsApi", () => ({ reapplyAccount: () => mockReapply() }));
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ refreshUser: mockRefreshUser }) }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { TrainerReviewHubCard } from "../softGate/TrainerReviewHubCard";

const refetch = jest.fn();

function gate(reviewStatus: string) {
  mockGate = {
    softGate: true,
    reviewStatus,
    feedbackMessage: "",
    rejectionReason: "Add your coaching history.",
    status: { status: reviewStatus === "rejected" ? "rejected" : "pending" },
    refetch,
  };
}

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(TrainerReviewHubCard));
  });
  return tree;
}

const button = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll((n) => String(n.type) === "Button" && n.props.label === label)[0];

beforeEach(() => jest.clearAllMocks());

it("sends the application in again and reloads where it stands", async () => {
  gate("rejected");
  mockReapply.mockResolvedValue(undefined);
  const tree = render();
  await act(async () => button(tree, "softGate.submitAgain").props.onPress());
  expect(mockReapply).toHaveBeenCalledTimes(1);
  expect(refetch).toHaveBeenCalled();
  expect(mockRefreshUser).toHaveBeenCalled();
});

it("says why when the server refuses, and reloads in case it is no longer rejected", async () => {
  gate("rejected");
  mockReapply.mockRejectedValue(new Error("Account is not in rejected state"));
  const tree = render();
  await act(async () => button(tree, "softGate.submitAgain").props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain("Account is not in rejected state");
  expect(refetch).toHaveBeenCalled();
});

it("is not offered while the application is under review", () => {
  gate("under_review");
  expect(button(render(), "softGate.submitAgain")).toBeUndefined();
});
