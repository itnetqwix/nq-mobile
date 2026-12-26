import { configureStore } from "@reduxjs/toolkit";

const mockGetCurrentUser = jest.fn();
const mockRefresh = jest.fn();
const mockLoadCache = jest.fn();

jest.mock("../../features/auth/api/authApi", () => ({
  getCurrentUser: (...a: unknown[]) => mockGetCurrentUser(...a),
  postLogin: jest.fn(),
  resolveAccountType: () => "Trainee",
}));
jest.mock("../../features/auth/api/authSessionsApi", () => ({
  ensureAuthSessionRegistered: jest.fn(),
  postLogout: jest.fn(),
  revokeOtherAuthSessions: jest.fn(),
}));
jest.mock("../../features/auth/session/tokenStorage", () => ({
  clearSession: jest.fn(),
  getAccessToken: jest.fn().mockResolvedValue("token"),
  getAccountType: jest.fn().mockResolvedValue("Trainee"),
  getSessionId: jest.fn().mockResolvedValue("sid"),
  saveSession: jest.fn(),
}));
jest.mock("../../features/auth/session/profileCache", () => ({
  loadProfileCache: () => mockLoadCache(),
}));
jest.mock("../../features/auth/session/keepOtherDevices", () => ({
  getKeepOtherDevicesSignedIn: jest.fn(),
}));
jest.mock("../../api/authRefresh", () => ({
  isDefinitiveAuthFailure: (e: { status?: number }) => e?.status === 401,
  refreshAccessTokenResult: () => mockRefresh(),
}));
jest.mock("../../features/chats/crypto/chatKeysApi", () => ({ registerMyChatPublicKey: jest.fn() }));
jest.mock("../../i18n/applyLanguageFromUser", () => ({ applyLanguageFromUser: jest.fn() }));
jest.mock("../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "error" }));
jest.mock("../../lib/http/parseLoginResponse", () => ({
  extractLoginTokens: jest.fn(),
  summarizeLoginPayloadKeys: jest.fn(),
}));

import authReducer, { HYDRATE_WAIT_BUDGET_MS, hydrateAuth } from "../slices/authSlice";

const makeStore = () => configureStore({ reducer: { auth: authReducer } });
const cached = { user: { name: "cached" }, accountType: "Trainee" };
const later = <T>(ms: number, value: T) => new Promise<T>((r) => setTimeout(() => r(value), ms));

beforeEach(() => {
  jest.useFakeTimers();
  mockGetCurrentUser.mockReset();
  mockRefresh.mockReset();
  mockLoadCache.mockReset().mockResolvedValue(cached);
});
afterEach(() => jest.useRealTimers());

describe("hydrateAuth cold start", () => {
  it("uses the server profile when it answers in time", async () => {
    mockGetCurrentUser.mockResolvedValue({ name: "fresh" });
    const store = makeStore();
    await store.dispatch(hydrateAuth());
    expect(store.getState().auth.user).toEqual({ name: "fresh" });
  });

  it("opens on the cached profile when the server is slow, then applies the fresh one", async () => {
    mockGetCurrentUser.mockImplementation(() => later(5000, { name: "fresh" }));
    const store = makeStore();
    const done = store.dispatch(hydrateAuth());
    await jest.advanceTimersByTimeAsync(HYDRATE_WAIT_BUDGET_MS);
    await done;
    expect(store.getState().auth).toMatchObject({ status: "signedIn", user: { name: "cached" } });
    await jest.advanceTimersByTimeAsync(5000);
    expect(store.getState().auth.user).toEqual({ name: "fresh" });
  });

  it("signs out when a late answer says the session is invalid", async () => {
    mockGetCurrentUser.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject({ status: 401 }), 3000))
    );
    mockRefresh.mockResolvedValue("unauthorized");
    const store = makeStore();
    const done = store.dispatch(hydrateAuth());
    await jest.advanceTimersByTimeAsync(HYDRATE_WAIT_BUDGET_MS);
    await done;
    expect(store.getState().auth.status).toBe("signedIn");
    await jest.advanceTimersByTimeAsync(3000);
    expect(store.getState().auth.status).toBe("signedOut");
  });

  it("keeps the session when the refresh after a 401 cannot be answered", async () => {
    const { clearSession } = jest.requireMock("../../features/auth/session/tokenStorage");
    (clearSession as jest.Mock).mockClear();
    mockGetCurrentUser.mockRejectedValue({ status: 401 });
    mockRefresh.mockResolvedValue("failed");
    const store = makeStore();
    await store.dispatch(hydrateAuth());
    expect(clearSession).not.toHaveBeenCalled();
    expect(store.getState().auth).toMatchObject({ status: "signedIn", user: { name: "cached" } });
  });

  it("waits for the server when there is no cached profile", async () => {
    mockLoadCache.mockResolvedValue(null);
    mockGetCurrentUser.mockImplementation(() => later(5000, { name: "fresh" }));
    const store = makeStore();
    const done = store.dispatch(hydrateAuth());
    await jest.advanceTimersByTimeAsync(HYDRATE_WAIT_BUDGET_MS);
    expect(store.getState().auth.status).toBe("loading");
    await jest.advanceTimersByTimeAsync(5000);
    await done;
    expect(store.getState().auth.user).toEqual({ name: "fresh" });
  });
});
