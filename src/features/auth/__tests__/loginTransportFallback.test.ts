/**
 * A WebView timeout has to fall back to native fetch, not surface as the sign-in error. What the
 * server answers over native fetch (all of Android, and that fallback) has to reach the person.
 */
jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.mock("../../../api/client", () => ({ apiClient: {} }));
jest.mock("../../../api/browserRequestHeaders", () => ({ browserLikeUserAgent: () => "test" }));
jest.mock("../../../config/env", () => ({ API_BASE_URL: "https://api.test" }));
jest.mock("../session/clientSessionHeaders", () => ({ getClientSessionHeaders: () => ({}) }));
let mockWebView = true;
jest.mock("../../../api/iosWebViewFetch", () => ({
  iosWebViewFetch: jest.fn(async () => {
    throw new Error("WebView fetch timed out after 25000ms");
  }),
  iosWebViewFetchAvailable: () => mockWebView,
}));

import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";
import { postLogin } from "../api/authApi";

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

it("signs in over native fetch when the WebView request times out", async () => {
  (expoFetch as jest.Mock).mockResolvedValue({ status: 200, text: async () => '{"result":1}' });
  await expect(postLogin({ email: "a@b.co", password: "x" })).resolves.toEqual({ result: 1 });
  expect(expoFetch).toHaveBeenCalledTimes(1);
});

describe.each([
  ["Android", "android" as const],
  ["iOS after a WebView timeout", "ios" as const],
])("a sign-in answered over native fetch on %s", (_where, os) => {
  const nativeFetch = jest.fn();
  const realFetch = globalThis.fetch;
  const signIn = () => postLogin({ email: "a@b.co", password: "x" });

  beforeEach(() => {
    mockWebView = os === "ios";
    (Platform as { OS: string }).OS = os;
    nativeFetch.mockReset();
    (expoFetch as jest.Mock).mockImplementation(nativeFetch);
    globalThis.fetch = nativeFetch as unknown as typeof fetch;
  });
  afterAll(() => {
    mockWebView = true;
    (Platform as { OS: string }).OS = "ios";
    globalThis.fetch = realFetch;
  });

  it("shows the server's message, with what it said about the lock", async () => {
    nativeFetch.mockResolvedValue({
      status: 400,
      text: async () => '{"error":"Invalid email or password.","attemptsLeft":2}',
    });
    await expect(signIn()).rejects.toMatchObject({
      message: "Invalid email or password.",
      status: 400,
      data: { attemptsLeft: 2 },
    });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no answer arrives", () => nativeFetch.mockRejectedValue(new TypeError("Network request failed"))],
    [
      "an error page comes back instead of the server's answer",
      () => nativeFetch.mockResolvedValue({ status: 502, text: async () => "<html>Bad gateway</html>" }),
    ],
  ])("still points at the connection when %s", async (_what, arrange) => {
    arrange();
    await expect(signIn()).rejects.toThrow("Sign-in failed. Check your connection and try again.");
  });
});
