jest.mock("../../../config/env", () => ({
  API_BASE_URL: "https://api.example.test",
  API_BASE_URL_CONFIGURED: "https://api.example.test",
  isLocalDevApiHost: () => false,
}));

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

import { AxiosError, type AxiosResponse } from "axios";
import { getApiErrorMessage, getApiRequestId } from "../getApiErrorMessage";

const failure = (status: number, headers: Record<string, string> = {}, data: unknown = { error: "Boom" }) => {
  const err = new AxiosError("Request failed", "ERR_BAD_RESPONSE");
  err.response = { status, headers, data, statusText: "", config: {} } as unknown as AxiosResponse;
  return err;
};

describe("getApiErrorMessage request reference", () => {
  it("appends the request id to server errors", () => {
    expect(getApiErrorMessage(failure(500, { "x-request-id": "req-123" }))).toBe("Boom (Ref: req-123)");
  });

  it("maps Stripe IP-restriction wording from a thrown Error", () => {
    expect(
      getApiErrorMessage(
        new Error("The API key provided does not allow requests from your IP address.")
      )
    ).toMatch(/temporarily unavailable/i);
  });

  it("leaves client errors clean", () => {
    expect(getApiErrorMessage(failure(400, { "x-request-id": "req-123" }, { error: "Invalid email" }))).toBe(
      "Invalid email"
    );
  });

  it("falls back to the id the app sent, and to no ref when there is none", () => {
    const err = failure(502);
    err.config = { headers: { "X-Request-Id": "m-sent" } } as never;
    expect(getApiRequestId(err)).toBe("m-sent");
    expect(getApiErrorMessage(failure(503))).toBe("Boom");
  });
});
