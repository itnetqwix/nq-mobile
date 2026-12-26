/**
 * F11 (no way back from Forgot password), F12 (Apple cancel), F13 (failed unlock),
 * F16 (silent Google failure), F17 (sessions screen errors and strings).
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("../../../theme", () => require("./support/rn").theme());
jest.mock("@/i18n/useAppTranslation", () => require("./support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("./support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => require("./support/rn").uiKit());
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: { friendly?: string; message: string }) => e.friendly ?? e.message,
}));
jest.mock("../../../lib/haptics", () => ({ haptics: {} }));
jest.mock("../../../lib/motion/FadeInView", () => ({
  FadeInView: require("./support/rn").host("FadeInView"),
}));
jest.mock("../../../components/brand/NetqwixLogo", () => ({ NetqwixLogo: () => null }));
jest.mock("../../../components/brand/NetQwixLoader", () => ({
  NetQwixLoader: require("./support/rn").host("Loader"),
}));
jest.mock("../../../components/brand/LoaderProvider", () => ({
  useLoader: () => ({ showLoader: jest.fn(), hideLoader: jest.fn() }),
}));
jest.mock("../../../constants/images", () => ({ brandImages: {} }));
jest.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("../lib/lastAuthMethod", () => ({ setLastAuthMethod: jest.fn() }));
jest.mock(
  "expo-apple-authentication",
  () => ({
    isAvailableAsync: jest.fn(async () => true),
    AppleAuthenticationButton: require("./support/rn").host("AppleButton"),
    AppleAuthenticationButtonType: {},
    AppleAuthenticationButtonStyle: {},
  }),
  { virtual: true }
);
const mockApple = jest.fn();
let mockGoogleResponse: unknown = null;
jest.mock("../api/socialAuth", () => ({
  signInWithAppleNative: () => mockApple(),
  postAppleVerify: jest.fn(),
  postGoogleVerify: jest.fn(async () => ({ kind: "tokens", access_token: "a" })),
  isGoogleConfiguredForPlatform: () => true,
  useGoogleAuthRequest: () => [{}, mockGoogleResponse, jest.fn()],
}));
jest.mock("../../../lib/jwt/decodeJwtPayload", () => ({
  emailFromIdToken: () => "a@b.co",
  nameFromIdToken: () => null,
  pictureFromIdToken: () => null,
}));
const mockRequireUnlock = jest.fn();
jest.mock("../security/appUnlock", () => ({ requireAppUnlock: () => mockRequireUnlock() }));
jest.mock("../security/coldStartUnlock", () => ({
  getColdStartUnlockSnapshot: () => ({ attempted: true, succeeded: false }),
}));
const mockSignOut = jest.fn(async () => undefined);
jest.mock("../context/AuthContext", () => ({ useAuth: () => ({ signOut: mockSignOut }) }));
jest.mock("../api/authApi", () => ({ postForgotPassword: jest.fn() }));
const mockSessions = jest.fn();
const mockRevoke = jest.fn(async () => undefined);
jest.mock("../api/authSessionsApi", () => ({
  fetchAuthSessions: () => mockSessions(),
  revokeAuthSession: () => mockRevoke(),
  revokeOtherAuthSessions: jest.fn(),
}));
const mockUnregister = jest.fn(async () => undefined);
jest.mock("../../notifications/pushTokens", () => ({
  unregisterDevicePushToken: () => mockUnregister(),
  registerDevicePushToken: jest.fn(async () => null),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Alert } from "react-native";
import { AppleSignInButton } from "../components/AppleSignInButton";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { AppUnlockGate } from "../components/AppUnlockGate";
import { ForgotPasswordScreen } from "../screens/ForgotPasswordScreen";
import { ActiveSessionsScreen } from "../screens/ActiveSessionsScreen";
import { isSigningOut } from "../../../lib/auth/authSessionGuard";

const alert = Alert.alert as unknown as jest.Mock;
const navigation = { navigate: jest.fn(), goBack: jest.fn() };

async function render(element: React.ReactElement) {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(element);
  });
  return tree;
}
const all = (tree: TestRenderer.ReactTestRenderer, type: string) =>
  tree.root.findAll((n) => (n.type as unknown) === type);
const button = (tree: TestRenderer.ReactTestRenderer, label: string) =>
  tree.root.find((n) => (n.type as unknown) === "Button" && n.props.label === label);

beforeEach(() => {
  jest.clearAllMocks();
});

const socialProps = { navigation, busy: false, setBusy: jest.fn() };

describe("Apple sign-in", () => {
  const press = async () => {
    const tree = await render(
      React.createElement(AppleSignInButton, { ...socialProps, onTokens: jest.fn() } as never)
    );
    await act(async () => all(tree, "AppleButton")[0].props.onPress());
  };

  it("says nothing when the person cancels the sheet", async () => {
    mockApple.mockRejectedValue(
      Object.assign(new Error("The user canceled"), { code: "ERR_REQUEST_CANCELED" })
    );
    await press();
    expect(alert).not.toHaveBeenCalled();
  });

  it("still reports a real failure", async () => {
    mockApple.mockRejectedValue(new Error("boom"));
    await press();
    expect(alert).toHaveBeenCalledWith("Apple Sign In failed", "boom");
  });
});

describe("Google sign-in", () => {
  const element = (onTokens: jest.Mock) =>
    React.createElement(GoogleSignInButton, { ...socialProps, onTokens } as never);

  it("reports a success that carries no identity token", async () => {
    mockGoogleResponse = { type: "success", authentication: null, params: {} };
    await render(element(jest.fn()));
    expect(alert).toHaveBeenCalled();
  });

  it("reports an error response", async () => {
    mockGoogleResponse = { type: "error", error: { message: "access_denied" } };
    await render(element(jest.fn()));
    expect(alert).toHaveBeenCalled();
  });

  it("handles one response once, even when the parent passes a new callback", async () => {
    mockGoogleResponse = { type: "success", authentication: { idToken: "t" } };
    const first = jest.fn();
    const second = jest.fn();
    const tree = await render(element(first));
    await act(async () => tree.update(element(second)));
    expect(first.mock.calls.length + second.mock.calls.length).toBe(1);
  });
});

describe("app unlock", () => {
  const gate = () =>
    render(React.createElement(AppUnlockGate, null, React.createElement("Dashboard")));

  it("offers another try after a failed or cancelled biometric check", async () => {
    mockRequireUnlock.mockResolvedValue(true);
    const tree = await gate();
    await act(async () => button(tree, "common.tryAgain").props.onPress());
    expect(all(tree, "Dashboard")).toHaveLength(1);
  });

  it("offers a way out", async () => {
    const tree = await gate();
    await act(async () => button(tree, "auth.signOut").props.onPress());
    expect(mockSignOut).toHaveBeenCalled();
  });
});

describe("forgot password", () => {
  it("has a back control on the request form", async () => {
    const tree = await render(
      React.createElement(ForgotPasswordScreen as never, { navigation })
    );
    await act(async () => button(tree, "auth.backToSignIn").props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith("Login");
  });
});

describe("active sessions", () => {
  const current = {
    id: "1",
    publicId: "p",
    deviceLabel: "This phone",
    clientType: "mobile",
    platform: "ios",
    loginMethod: "magic-link",
    ipAddress: "",
    createdAt: "",
    lastUsedAt: "",
    isCurrent: true,
  };

  it("shows the server's message, not the transport error", async () => {
    mockSessions.mockRejectedValue(
      Object.assign(new Error("Request failed with status code 500"), {
        friendly: "Something broke on our side",
      })
    );
    const tree = await render(React.createElement(ActiveSessionsScreen));
    const shown = JSON.stringify(tree.toJSON());
    expect(shown).toContain("Something broke on our side");
    expect(shown).not.toContain("status code");
  });

  it("has no hard-coded English", async () => {
    mockSessions.mockResolvedValue([current]);
    const tree = await render(React.createElement(ActiveSessionsScreen));
    const shown = JSON.stringify(tree.toJSON());
    for (const english of ["Sign out on this device", "This device", "Signed in", "Last active"]) {
      expect(shown).not.toContain(`"${english}`);
    }
  });

  it("removes the push token before ending this device's session", async () => {
    mockSessions.mockResolvedValue([current]);
    const tree = await render(React.createElement(ActiveSessionsScreen));
    const revoke = tree.root.find(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        n.findAll((c) => c.props.children === "activeSessions.signOutThisDevice").length > 0
    );
    act(() => revoke.props.onPress());
    await act(async () => alert.mock.calls[0][2][1].onPress());
    expect(mockUnregister.mock.invocationCallOrder[0]).toBeLessThan(
      mockRevoke.mock.invocationCallOrder[0]
    );
  });

  it("counts as signing out while this device's session is being ended", async () => {
    mockSessions.mockResolvedValue([current]);
    const seen: boolean[] = [];
    mockRevoke.mockImplementationOnce(async () => void seen.push(isSigningOut()));
    const tree = await render(React.createElement(ActiveSessionsScreen));
    const revoke = tree.root.find(
      (n) =>
        (n.type as unknown) === "Pressable" &&
        n.findAll((c) => c.props.children === "activeSessions.signOutThisDevice").length > 0
    );
    alert.mockClear();
    act(() => revoke.props.onPress());
    await act(async () => alert.mock.calls[0][2][1].onPress());
    expect(seen).toEqual([true]);
    expect(isSigningOut()).toBe(false);
  });
});
