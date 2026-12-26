/** A 401 that answers a session we are ending ourselves is not an expired session. */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;
let mockToken: string | null = "access-1";

jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("../../config/env", () => ({ API_BASE_URL: "http://test.invalid" }));
jest.mock("../browserRequestHeaders", () => ({ getBrowserLikeRequestHeaders: () => ({}) }));
jest.mock("../expoFetchForAxios", () => ({ expoFetchForAxios: jest.fn() }));
jest.mock("../httpDebug", () => ({
  logHttpErrorDebug: jest.fn(),
  logHttpRequestDebug: jest.fn(),
  logHttpResponseDebug: jest.fn(),
}));
jest.mock("../../features/system-states/hooks/useSystemStateFromError", () => ({
  isMaintenanceResponse: () => false,
}));
jest.mock("../../lib/security/certPinning", () => ({ assertCertificatePinningAllowed: () => true }));
jest.mock("../../features/auth/session/tokenStorage", () => ({
  getAccessToken: jest.fn(async () => mockToken),
  getSessionId: jest.fn(async () => null),
}));
jest.mock("../../features/auth/session/clientSessionHeaders", () => ({
  getClientSessionHeaders: () => ({}),
}));
jest.mock("../../lib/apiCallTelemetry", () => ({ recordApiCall: jest.fn() }));
jest.mock("../../lib/sentry", () => ({ recordApiFailure: jest.fn() }));
jest.mock("../../lib/posthog", () => ({
  capturePostHogException: jest.fn(),
  getPostHogTracingHeaders: () => ({}),
}));
const mockRefresh = jest.fn(async () => "unauthorized");
jest.mock("../authRefresh", () => ({ refreshAccessTokenResult: () => mockRefresh() }));

import type { InternalAxiosRequestConfig } from "axios";
import { apiClient } from "../client";
import { onSessionExpired } from "../../lib/auth/sessionEvents";
import { expectSessionEnd, whileSigningOut } from "../../lib/auth/authSessionGuard";

const expired = jest.fn();
onSessionExpired(expired);

/** Answers 401, after running `meanwhile` as if the request were still in flight. */
function answer401(meanwhile: () => void = () => {}) {
  return (config: InternalAxiosRequestConfig) => {
    meanwhile();
    return Promise.reject(
      Object.assign(new Error("401"), { config, response: { status: 401, data: {}, headers: {} } })
    );
  };
}

beforeEach(() => {
  mockToken = "access-1";
  expired.mockClear();
  mockRefresh.mockClear();
});

it("still ends the session on a 401 for the token in use", async () => {
  await expect(apiClient.get("/user/me", { adapter: answer401() })).rejects.toThrow("401");
  expect(expired).toHaveBeenCalledTimes(1);
});

it("keeps the session when the refresh could not be answered", async () => {
  mockRefresh.mockResolvedValueOnce("failed");
  await expect(apiClient.get("/user/me", { adapter: answer401() })).rejects.toThrow("401");
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(expired).not.toHaveBeenCalled();
});

it("sends the request again with the new token after a refresh", async () => {
  mockRefresh.mockImplementationOnce(async () => {
    mockToken = "access-2";
    return "ok";
  });
  const sent: unknown[] = [];
  const adapter = async (config: InternalAxiosRequestConfig) => {
    sent.push(config.headers.Authorization);
    if (sent.length === 1) return answer401()(config);
    return { data: "fine", status: 200, statusText: "OK", headers: {}, config };
  };
  await expect(apiClient.get("/user/me", { adapter })).resolves.toMatchObject({ data: "fine" });
  expect(sent).toEqual(["Bearer access-1", "Bearer access-2"]);
  expect(expired).not.toHaveBeenCalled();
});

it("ignores a 401 that arrives while the person is signing out", async () => {
  await whileSigningOut(async () => {
    await expect(apiClient.get("/user/me", { adapter: answer401() })).rejects.toThrow("401");
  });
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});

it("ignores a late 401 for a token that has since been removed", async () => {
  const adapter = answer401(() => {
    mockToken = null;
  });
  await expect(apiClient.get("/user/me", { adapter })).rejects.toThrow("401");
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});

it("ignores a 401 while the server is expected to end the session, but still tries a refresh", async () => {
  const release = expectSessionEnd();
  await expect(apiClient.get("/notifications", { adapter: answer401() })).rejects.toThrow("401");
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(expired).not.toHaveBeenCalled();

  release();
  release();
  await expect(apiClient.get("/notifications", { adapter: answer401() })).rejects.toThrow("401");
  expect(expired).toHaveBeenCalledTimes(1);
});
