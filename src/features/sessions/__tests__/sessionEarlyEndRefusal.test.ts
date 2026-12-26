import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Alert } from "react-native";
import { SessionEarlyEndActions } from "../components/SessionEarlyEndActions";

const REFUSAL = "This lesson has not started yet. You can end it once it has begun.";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("../../../components/ui", () => require("../../auth/__tests__/support/rn").uiKit());
jest.mock("../../home/api/homeApi", () => ({
  endSessionEarly: jest.fn(async () => {
    throw Object.assign(new Error("Request failed with status code 400"), {
      response: { status: 400, data: { error: "This lesson has not started yet. You can end it once it has begun." } },
    });
  }),
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: any, fallback: string) => e?.response?.data?.error ?? fallback,
}));
jest.mock("../../calling/components/EarlyEndReasonModal", () => ({
  EarlyEndReasonModal: require("../../auth/__tests__/support/rn").host("EarlyEndReasonModal"),
}));
jest.mock("../../calling/callRejoinStore", () => ({ setLastInterruptedSession: jest.fn() }));
jest.mock("../../../lib/queryInvalidation", () => ({}));
jest.mock("../../../lib/sessions/sessionUtils", () => ({
  canEnterLesson: () => true,
  canPromptEarlySessionEnd: () => true,
  meetingParamsForSession: () => ({}),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: false,
});
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../navigation/navigationRef", () => ({ navigationRef: { isReady: () => false } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the server's reason when ending from the sessions list is refused", async () => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      React.createElement(SessionEarlyEndActions, { session: { _id: "s1" }, isTrainer: false })
    );
  });
  const form = tree.root.find((n) => n.type === ("EarlyEndReasonModal" as never));
  await act(async () => void (await form.props.onConfirm({ reasonCode: "other" })));

  expect(Alert.alert).toHaveBeenCalledWith("sessions.earlyEndFailedTitle", REFUSAL);
  act(() => tree.unmount());
});
