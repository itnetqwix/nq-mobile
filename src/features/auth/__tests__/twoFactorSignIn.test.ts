/**
 * F1: every sign-in route must understand `two_factor_required` (no tokens) and finish the
 * challenge, instead of failing with "Unexpected login response".
 */
jest.mock("react-native", () => require("./support/rn").reactNative());

const mockPost = jest.fn();
jest.mock("../../../api/client", () => ({
  apiClient: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn(), delete: jest.fn() },
}));
jest.mock("expo/fetch", () => ({ fetch: jest.fn() }), { virtual: true });
jest.mock("expo-apple-authentication", () => ({}));
jest.mock("expo-auth-session/providers/google", () => ({}));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock("../../../config/env", () => ({ API_BASE_URL: "http://test.invalid" }));
jest.mock("../../../api/browserRequestHeaders", () => ({ browserLikeUserAgent: () => "t" }));
jest.mock("../session/clientSessionHeaders", () => ({ getClientSessionHeaders: () => ({}) }));
jest.mock("../../../api/iosWebViewFetch", () => ({
  iosWebViewFetch: jest.fn(),
  iosWebViewFetchAvailable: () => false,
}));

import { getTwoFactorChallenge } from "../lib/twoFactorChallenge";
import { postGoogleVerify, postAppleVerify } from "../api/socialAuth";
import { postMagicLinkVerify } from "../api/magicLinkApi";
import { postTwoFactorChallenge } from "../api/twoFactorApi";
import { isAuthCredentialExchangePath } from "../../../api/axiosAuthMeta";

/** Shape `authService.login` returns when TOTP is on. */
const challengeBody = {
  status: "SUCCESS",
  code: 200,
  result: {
    data: { two_factor_required: true, challenge_token: "chal-1", account_type: "Trainer" },
  },
};

const tokenBody = {
  status: "SUCCESS",
  result: { data: { access_token: "a", refresh_token: "r", session_id: "s", account_type: "Trainer" } },
};

beforeEach(() => mockPost.mockReset());

describe("two-factor challenge detection", () => {
  it.each([
    ["Google", () => postGoogleVerify({ email: "a@b.co", id_token: "x" })],
    ["Apple", () => postAppleVerify({ identity_token: "x" })],
    ["email code", () => postMagicLinkVerify({ email: "a@b.co", code: "123456" })],
  ])("%s sign-in reports the challenge", async (_name, call) => {
    mockPost.mockResolvedValue({ data: challengeBody });
    const error = await call().then(
      () => null,
      (e: unknown) => e
    );
    expect(getTwoFactorChallenge(error)).toEqual({ challengeToken: "chal-1" });
  });

  it("ignores ordinary errors", () => {
    expect(getTwoFactorChallenge(new Error("nope"))).toBeNull();
    expect(getTwoFactorChallenge(undefined)).toBeNull();
  });

  it("posts the challenge token and code, and returns the session tokens", async () => {
    mockPost.mockResolvedValue({ data: tokenBody });
    const tokens = await postTwoFactorChallenge({ challengeToken: "chal-1", code: " 123456 " });
    expect(mockPost).toHaveBeenCalledWith("/auth/2fa/challenge", {
      challenge_token: "chal-1",
      code: "123456",
    });
    expect(tokens.access_token).toBe("a");
  });

  it("never sends a stale bearer with the challenge", () => {
    expect(isAuthCredentialExchangePath("/auth/2fa/challenge")).toBe(true);
  });
});
