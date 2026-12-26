/** F6: a parent re-render must not throw away the code that was just sent. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("../../../theme", () => require("./support/rn").theme());
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: Error) => e.message,
}));
jest.mock("@/i18n/useAppTranslation", () => require("./support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("./support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => require("./support/rn").uiKit());
const mockCheck = jest.fn(async () => ({ available: true }));
jest.mock("../api/signupOtpApi", () => ({
  checkSignupContact: () => mockCheck(),
  sendSignupOtp: jest.fn(async () => ({})),
  verifySignupOtp: jest.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { SignupInlineOtp } from "../components/SignupInlineOtp";

it("keeps the code field and does not re-check the email when the parent re-renders", async () => {
  jest.useFakeTimers();
  const element = () =>
    React.createElement(SignupInlineOtp, {
      channel: "email",
      email: "sam@example.com",
      verified: false,
      onVerified: () => undefined,
      // A new function each render, as SignUpScreen passes it.
      onPendingInvite: () => undefined,
    });
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(element());
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
  const find = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  await act(async () => find("Button")[0].props.onPress());
  expect(find("FormField")).toHaveLength(1);

  await act(async () => tree.update(element()));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
  expect(find("FormField")).toHaveLength(1);
  expect(mockCheck).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});
