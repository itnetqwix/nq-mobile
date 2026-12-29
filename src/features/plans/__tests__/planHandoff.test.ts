const mockPost = jest.fn();
const mockOpenURL = jest.fn();
const rn = { Platform: { OS: "android" }, Linking: { openURL: (...a: unknown[]) => mockOpenURL(...a) } };

jest.mock("react-native", () => rn);
jest.mock("../../../api/client", () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a) } }));

import { API_ROUTES } from "../../../config/apiRoutes";
import { openPlanOnWeb, PlanHandoffError } from "../planHandoff";

const URL_OK = "https://www.netqwix.com/auth/handoff?t=abc";

beforeEach(() => {
  mockPost.mockReset();
  mockOpenURL.mockReset();
  mockOpenURL.mockResolvedValue(undefined);
  rn.Platform.OS = "android";
});

describe("openPlanOnWeb", () => {
  it("android: posts the target and opens the returned url", async () => {
    mockPost.mockResolvedValue({ data: { url: URL_OK } });
    await openPlanOnWeb("renew");
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(API_ROUTES.user.storageWebHandoff, { target: "renew" });
    expect(mockOpenURL).toHaveBeenCalledWith(URL_OK);
  });

  it("android: reads the url from a wrapped { data: { data } } envelope", async () => {
    mockPost.mockResolvedValue({ data: { data: { url: URL_OK } } });
    await openPlanOnWeb("billing");
    expect(mockPost).toHaveBeenCalledWith(API_ROUTES.user.storageWebHandoff, { target: "billing" });
    expect(mockOpenURL).toHaveBeenCalledWith(URL_OK);
  });

  it("ios: no api call and no Linking call", async () => {
    rn.Platform.OS = "ios";
    await openPlanOnWeb("renew");
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it("api error: throws a retryable error and never opens a url", async () => {
    mockPost.mockRejectedValue(new Error("Network Error"));
    await expect(openPlanOnWeb("renew")).rejects.toMatchObject({ name: "PlanHandoffError", code: "failed" });
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it("403 handoff_not_available: reports unavailable, never opens a url", async () => {
    // The server's real body (nq-backend-main planHandoffService.test.ts): the reason is in `error`.
    const data = {
      status: "FAIL",
      success: 0,
      code: "forbidden",
      error: "handoff_not_available",
      message: "handoff_not_available",
    };
    mockPost.mockRejectedValue({ response: { status: 403, data } });
    await expect(openPlanOnWeb("renew")).rejects.toMatchObject({ code: "unavailable" });
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it("another 403 stays a retryable error", async () => {
    mockPost.mockRejectedValue({ response: { status: 403, data: { code: "forbidden", error: "Sign in again" } } });
    await expect(openPlanOnWeb("renew")).rejects.toMatchObject({ code: "failed" });
  });

  it("rejects a missing or non-http(s) url without opening anything", async () => {
    for (const data of [{}, { url: "" }, { url: "javascript:alert(1)" }, { url: "intent://x#Intent;end" }]) {
      mockPost.mockResolvedValueOnce({ data });
      await expect(openPlanOnWeb("plans")).rejects.toBeInstanceOf(PlanHandoffError);
    }
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it("a Linking failure surfaces as a retryable error", async () => {
    mockPost.mockResolvedValue({ data: { url: URL_OK } });
    mockOpenURL.mockRejectedValue(new Error("no browser"));
    await expect(openPlanOnWeb("autopay")).rejects.toMatchObject({ code: "failed" });
  });

  it("never logs the url", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    mockPost.mockResolvedValue({ data: { url: URL_OK } });
    await openPlanOnWeb("renew");
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain("abc");
      s.mockRestore();
    }
  });
});
