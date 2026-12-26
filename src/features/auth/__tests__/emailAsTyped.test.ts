/**
 * Addresses go out as typed, so an account stored with capitals can be opened. Servers that
 * matched exactly (most accounts stored lower-cased) get one more try that way when they refuse.
 */
jest.mock("react-native", () => require("./support/rn").reactNative());
jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
const mockPost = jest.fn();
jest.mock("../../../api/client", () => ({
  apiClient: { post: (url: string, body: unknown) => mockPost(url, body) },
}));
jest.mock("../../../api/browserRequestHeaders", () => ({ browserLikeUserAgent: () => "test" }));
jest.mock("../../../config/env", () => ({ API_BASE_URL: "https://api.test" }));
jest.mock("../session/clientSessionHeaders", () => ({ getClientSessionHeaders: () => ({}) }));
jest.mock("../../../api/iosWebViewFetch", () => ({
  iosWebViewFetch: jest.fn(),
  iosWebViewFetchAvailable: () => true,
}));
jest.mock("../lib/twoFactorChallenge", () => ({ throwIfTwoFactorRequired: () => undefined }));
jest.mock("../../../lib/http/parseLoginResponse", () => ({
  extractLoginTokens: () => ({ access_token: "t" }),
}));

import { fetch as expoFetch } from "expo/fetch";
import { iosWebViewFetch } from "../../../api/iosWebViewFetch";
import { postForgotPassword, postLogin } from "../api/authApi";
import { postMagicLinkRequest, postMagicLinkVerify } from "../api/magicLinkApi";

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const transport = iosWebViewFetch as jest.Mock;
const sentToLogin = () => transport.mock.calls.map(([request]) => JSON.parse(request.body).email);
const answer = (status: number, body: object = {}) => ({ status, text: JSON.stringify(body) });

beforeEach(() => {
  transport.mockReset();
  mockPost.mockReset();
});

describe("sign-in", () => {
  it("sends the address as typed, without stray spaces", async () => {
    transport.mockResolvedValue(answer(200, { result: 1 }));
    await postLogin({ email: "  Ann.Lee@Example.com ", password: "x" });
    expect(sentToLogin()).toEqual(["Ann.Lee@Example.com"]);
  });

  it("tries lower case once when an exact-match server refuses", async () => {
    transport.mockResolvedValueOnce(answer(400, { error: "Invalid credentials" }));
    transport.mockResolvedValueOnce(answer(200, { result: 1 }));
    await expect(postLogin({ email: "Ann@Example.com", password: "x" })).resolves.toEqual({ result: 1 });
    expect(sentToLogin()).toEqual(["Ann@Example.com", "ann@example.com"]);
  });

  it("reports the refusal when neither is accepted", async () => {
    transport.mockResolvedValue(answer(400, { error: "Invalid credentials" }));
    await expect(postLogin({ email: "Ann@Example.com", password: "x" })).rejects.toThrow(
      "Invalid credentials"
    );
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("also tries again when the refusal came over the fallback transport", async () => {
    transport.mockRejectedValue(new Error("WebView fetch timed out after 25000ms"));
    (expoFetch as jest.Mock)
      .mockResolvedValueOnce({ status: 400, text: async () => '{"error":"Invalid credentials"}' })
      .mockResolvedValueOnce({ status: 200, text: async () => '{"result":1}' });
    await expect(postLogin({ email: "Ann@Example.com", password: "x" })).resolves.toEqual({ result: 1 });
  });

  it.each([
    ["an address already in lower case", "ann@example.com", 400],
    ["a locked account", "Ann@Example.com", 429],
  ])("does not try again for %s", async (_what, email, status) => {
    transport.mockResolvedValue(answer(status, { error: "no" }));
    await expect(postLogin({ email, password: "x" })).rejects.toThrow("no");
    expect(transport).toHaveBeenCalledTimes(1);
  });
});

describe("password reset", () => {
  it("sends the address as typed", async () => {
    mockPost.mockResolvedValue({ data: {} });
    await postForgotPassword(" Ann@Example.com ");
    expect(mockPost.mock.calls.map(([, body]) => body.email)).toEqual(["Ann@Example.com"]);
  });

  it("tries lower case once when the server knows no such address", async () => {
    mockPost.mockRejectedValueOnce(Object.assign(new Error("no such user"), { response: { status: 400 } }));
    mockPost.mockResolvedValueOnce({ data: { ok: true } });
    await expect(postForgotPassword("Ann@Example.com")).resolves.toEqual({ ok: true });
    expect(mockPost.mock.calls.map(([, body]) => body.email)).toEqual([
      "Ann@Example.com",
      "ann@example.com",
    ]);
  });
});

it("sends the emailed-code requests as typed", async () => {
  mockPost.mockResolvedValue({ data: {} });
  await postMagicLinkRequest(" Ann@Example.com ");
  await postMagicLinkVerify({ email: "Ann@Example.com", code: "123456" });
  expect(mockPost.mock.calls.map(([, body]) => body.email)).toEqual([
    "Ann@Example.com",
    "Ann@Example.com",
  ]);
});
