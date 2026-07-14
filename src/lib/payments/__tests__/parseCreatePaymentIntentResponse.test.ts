import {
  parseCreatePaymentIntentResponse,
  resolvePaymentIntentBookingType,
} from "../parseCreatePaymentIntentResponse";

describe("parseCreatePaymentIntentResponse", () => {
  it("unwraps client_secret from axios envelope", () => {
    const res = {
      data: {
        status: 1,
        data: { client_secret: "pi_test_secret", id: "pi_test" },
      },
    };
    expect(parseCreatePaymentIntentResponse(res)).toEqual({
      skip: false,
      client_secret: "pi_test_secret",
      id: "pi_test",
    });
  });

  it("returns skip when server marks free checkout", () => {
    const res = { data: { data: { skip: true } } };
    expect(parseCreatePaymentIntentResponse(res)).toEqual({ skip: true });
  });

  it("throws with server message when secret missing", () => {
    const res = { data: { data: { message: "Quote expired" } } };
    expect(() => parseCreatePaymentIntentResponse(res)).toThrow("Quote expired");
  });

  it("unwraps client_secret from ResponseBuilder.result (backend shape)", () => {
    const res = {
      data: {
        status: 1,
        data: {
          code: 200,
          message: "Payment step ready.",
          result: { client_secret: "pi_nested_secret", id: "pi_nested" },
        },
      },
    };
    expect(parseCreatePaymentIntentResponse(res)).toEqual({
      skip: false,
      client_secret: "pi_nested_secret",
      id: "pi_nested",
    });
  });

  it("does not show success copy when secret is missing", () => {
    const res = {
      data: { data: { message: "Payment step ready." } },
    };
    expect(() => parseCreatePaymentIntentResponse(res)).toThrow(
      "Payment could not be started. Please try again."
    );
  });
});

describe("resolvePaymentIntentBookingType", () => {
  it("maps scheduled to session_booking", () => {
    expect(resolvePaymentIntentBookingType("scheduled")).toBe("session_booking");
  });
});
