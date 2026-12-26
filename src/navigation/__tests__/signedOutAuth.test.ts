/**
 * Without guest browsing the signed-out "Main" already is the sign-in flow. A second copy in a
 * full-screen modal over it froze iOS after sign-in, and took the sign-in web view off screen.
 */
const mockDispatch = jest.fn();
const mockNavigate = jest.fn();
let mockGuestBrowse = false;

jest.mock("@react-navigation/native", () => ({
  createNavigationContainerRef: () => ({
    isReady: () => true,
    dispatch: (action: unknown) => mockDispatch(action),
    navigate: (...args: unknown[]) => mockNavigate(...args),
  }),
  CommonActions: { reset: (state: unknown) => ({ type: "RESET", payload: state }) },
  StackActions: {
    popTo: (name: string, params?: unknown) => ({ type: "POP_TO", payload: { name, params } }),
  },
}));
jest.mock("../../config/env", () => ({
  get GUEST_BROWSE_ENABLED() {
    return mockGuestBrowse;
  },
}));
jest.mock("../../store/store", () => ({ store: { dispatch: jest.fn(async () => {}) } }));
jest.mock("../../store/slices/authSlice", () => ({ clearSessionLocalThunk: () => "clear" }));

import { navigateToAuthLogin, openSignedOutAuth } from "../navigationRef";

const everything = () => JSON.stringify([...mockDispatch.mock.calls, ...mockNavigate.mock.calls]);

beforeEach(() => {
  mockDispatch.mockClear();
  mockNavigate.mockClear();
  mockGuestBrowse = false;
});

it("goes to the signed-out root for Login and never opens a modal copy", async () => {
  await navigateToAuthLogin();
  expect(mockDispatch).toHaveBeenCalledWith({
    type: "POP_TO",
    payload: { name: "Main", params: { screen: "Login" } },
  });
  expect(everything()).not.toContain('"Auth"');
});

it("opens sign-up in the signed-out root with its details", () => {
  openSignedOutAuth("SignUp", { referralCode: "NQ1" });
  expect(mockDispatch).toHaveBeenCalledWith({
    type: "POP_TO",
    payload: { name: "Main", params: { screen: "SignUp", params: { referralCode: "NQ1" } } },
  });
  expect(mockNavigate).not.toHaveBeenCalled();
});

it("still uses the modal over guest Home when guest browsing is on", async () => {
  mockGuestBrowse = true;
  await navigateToAuthLogin();
  expect(mockDispatch).toHaveBeenCalledWith({
    type: "RESET",
    payload: {
      index: 1,
      routes: [{ name: "Main" }, { name: "Auth", params: { screen: "Login" } }],
    },
  });
});
