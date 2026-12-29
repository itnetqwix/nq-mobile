/** On iOS a plan refusal reaches every screen without the server's upgrade wording. */
import type { InternalAxiosRequestConfig } from "axios";
import i18next from "i18next";

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
const mockPlatform = { OS: "ios" };
jest.mock("react-native", () => ({ Platform: mockPlatform }));
jest.mock("../../config/env", () => ({ API_BASE_URL: "http://test.invalid", API_BASE_URL_CONFIGURED: "", isLocalDevApiHost: () => false }));
jest.mock("../browserRequestHeaders", () => ({ getBrowserLikeRequestHeaders: () => ({}) }));
jest.mock("../expoFetchForAxios", () => ({ expoFetchForAxios: jest.fn() }));
jest.mock("../httpDebug", () => ({ logHttpErrorDebug: jest.fn(), logHttpRequestDebug: jest.fn(), logHttpResponseDebug: jest.fn() }));
jest.mock("../../features/system-states/hooks/useSystemStateFromError", () => ({ isMaintenanceResponse: () => false }));
jest.mock("../../lib/security/certPinning", () => ({ assertCertificatePinningAllowed: () => true }));
jest.mock("../../features/auth/session/tokenStorage", () => ({ getAccessToken: async () => "a", getSessionId: async () => null }));
jest.mock("../../features/auth/session/clientSessionHeaders", () => ({ getClientSessionHeaders: () => ({}) }));
jest.mock("../../lib/apiCallTelemetry", () => ({ recordApiCall: jest.fn() }));
const mockReport = jest.fn();
jest.mock("../../lib/sentry", () => ({ recordApiFailure: (x: unknown) => mockReport(x) }));
jest.mock("../../lib/posthog", () => ({ capturePostHogException: jest.fn(), getPostHogTracingHeaders: () => ({}) }));
jest.mock("../authRefresh", () => ({ refreshAccessTokenResult: jest.fn() }));

import { apiClient } from "../client";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";

const SERVER = "Storage quota exceeded. Upgrade your plan in Settings.";
const refuse = (config: InternalAxiosRequestConfig) =>
  Promise.reject(
    Object.assign(new Error("400"), { isAxiosError: true, config, response: { status: 400, data: { message: SERVER }, headers: {} } })
  );
const shown = () => apiClient.post("/clips/presign", {}, { adapter: refuse }).catch((e) => getApiErrorMessage(e));

beforeAll(() => i18next.init({ resources: { en: { translation: require("../../i18n/locales/en.json") } }, lng: "en" }));

it("iOS shows the neutral text; the failure log keeps the original", async () => {
  mockPlatform.OS = "ios";
  expect(await shown()).toBe("There isn't enough storage space to save this.");
  expect(mockReport).toHaveBeenLastCalledWith(expect.objectContaining({ message: SERVER }));
});

it("Android shows the server's text", async () => {
  mockPlatform.OS = "android";
  expect(await shown()).toBe(SERVER);
});
