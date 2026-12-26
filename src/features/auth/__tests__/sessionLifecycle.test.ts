/**
 * F1 (password), F3 (push token removed on sign-out), F4 (remember me for non-password sign-in).
 */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;
const mockCalls: string[] = [];
const mockSecure = new Map<string, string>();

jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 1,
  getItemAsync: jest.fn(async (k: string) => mockSecure.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockSecure.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockSecure.delete(k)),
}));
jest.mock("expo-constants", () => ({ expoConfig: {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid-0001" }));
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-notifications", () => ({}));
jest.mock("../../../theme", () => require("./support/rn").theme());
jest.mock("../../../config/env", () => ({
  API_BASE_URL: "http://test.invalid",
  API_BASE_URL_CONFIGURED: "http://test.invalid",
  isLocalDevApiHost: () => false,
}));
jest.mock("../../../api/client", () => ({
  apiClient: {
    delete: jest.fn(async (url: string) => {
      const signedIn = mockSecure.has("token");
      mockCalls.push(`delete ${url} signedIn=${signedIn}`);
      return { data: {} };
    }),
  },
}));
const mockPostLogin = jest.fn();
jest.mock("../api/authApi", () => ({
  postLogin: (...a: unknown[]) => mockPostLogin(...a),
  getCurrentUser: jest.fn(async () => ({ _id: "u1", account_type: "Trainee" })),
  resolveAccountType: () => "Trainee",
}));
jest.mock("../api/authSessionsApi", () => ({
  ensureAuthSessionRegistered: jest.fn(async () => undefined),
  postLogout: jest.fn(async () => void mockCalls.push("logout")),
  revokeOtherAuthSessions: jest.fn(async () => 0),
}));
jest.mock("../session/profileCache", () => ({
  loadProfileCache: jest.fn(async () => null),
  clearProfileCache: jest.fn(async () => undefined),
}));
jest.mock("../session/keepOtherDevices", () => ({
  getKeepOtherDevicesSignedIn: jest.fn(async () => true),
}));
jest.mock("../../../api/authRefresh", () => ({
  isDefinitiveAuthFailure: () => false,
  refreshAccessTokenResult: jest.fn(),
}));
jest.mock("../../chats/crypto/chatKeysApi", () => ({
  registerMyChatPublicKey: jest.fn(async () => undefined),
}));
jest.mock("../../../i18n/applyLanguageFromUser", () => ({ applyLanguageFromUser: jest.fn() }));

import { configureStore } from "@reduxjs/toolkit";
import authReducer, {
  completeSessionFromTokens,
  signInThunk,
  signOutThunk,
} from "../../../store/slices/authSlice";
import { clearSession } from "../session/tokenStorage";
import { setRememberMe } from "../session/rememberMe";
import { postLogout } from "../api/authSessionsApi";
import { isSigningOut } from "../../../lib/auth/authSessionGuard";

const store = () => configureStore({ reducer: { auth: authReducer } });
const tokens = { access_token: "a", account_type: "Trainee", refresh_token: "r", session_id: "s" };

beforeEach(async () => {
  mockCalls.length = 0;
  mockSecure.clear();
  await clearSession();
  await setRememberMe(true);
  mockPostLogin.mockReset();
});

describe("password sign-in with two-factor on", () => {
  it("hands back the challenge and stores no session", async () => {
    mockPostLogin.mockResolvedValue({
      result: { data: { two_factor_required: true, challenge_token: "chal-1" } },
    });
    const s = store();
    const result = await s.dispatch(
      signInThunk({ email: "a@b.co", password: "x", rememberMe: false })
    );
    expect(signInThunk.rejected.match(result)).toBe(true);
    expect((result.payload as { twoFactor?: unknown }).twoFactor).toEqual({
      challengeToken: "chal-1",
      rememberMe: false,
    });
    expect(mockSecure.size).toBe(0);
  });
});

describe("sign-out", () => {
  it("removes this device's push token while still signed in, then logs out", async () => {
    const s = store();
    await s.dispatch(completeSessionFromTokens(tokens));
    await s.dispatch(signOutThunk());
    expect(mockCalls[0]).toMatch(/^delete \/notifications\/unregister-push-token\/.+ signedIn=true$/);
    expect(mockCalls[1]).toBe("logout");
    expect(mockSecure.has("token")).toBe(false);
  });

  it("marks the sign-out as running while the server ends the session", async () => {
    const seen: boolean[] = [];
    jest.mocked(postLogout).mockImplementationOnce(async () => void seen.push(isSigningOut()));
    const s = store();
    await s.dispatch(completeSessionFromTokens(tokens));
    await s.dispatch(signOutThunk());
    expect(seen).toEqual([true]);
    expect(isSigningOut()).toBe(false);
  });
});

describe("remember me", () => {
  it("a sign-in without the checkbox does not inherit an old 'off'", async () => {
    await setRememberMe(false);
    await store().dispatch(completeSessionFromTokens(tokens));
    expect(mockSecure.get("token")).toBe("a");
    expect(mockSecure.get("refresh_token")).toBe("r");
  });

  it("an explicit 'off' still keeps the session out of the keychain", async () => {
    await store().dispatch(completeSessionFromTokens({ ...tokens, rememberMe: false }));
    expect(mockSecure.has("token")).toBe(false);
  });

  it("password sign-in with the box unticked still keeps the session out of the keychain", async () => {
    mockPostLogin.mockResolvedValue({ result: { data: tokens } });
    await store().dispatch(signInThunk({ email: "a@b.co", password: "x", rememberMe: false }));
    expect(mockSecure.has("token")).toBe(false);
  });
});

describe("paused (hibernated) account", () => {
  it("passes the server's wake-up flag through to the login screen", async () => {
    mockPostLogin.mockRejectedValue(
      Object.assign(new Error("Account paused"), {
        data: { wakeUpRequired: true, accountState: "hibernated" },
      })
    );
    const result = await store().dispatch(signInThunk({ email: "a@b.co", password: "x" }));
    expect(result.payload).toMatchObject({ wakeUpRequired: true, accountState: "hibernated" });
  });
});
