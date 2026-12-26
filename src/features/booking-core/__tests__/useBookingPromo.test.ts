import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock("../../../api/client", () => ({
  apiClient: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a) },
}));
jest.mock("../../../config/apiRoutes", () => ({
  API_ROUTES: { promo: { visible: "/promo/visible", validate: "/promo/validate" } },
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (err: unknown, fallback: string) => (err as Error)?.message || fallback,
}));
jest.mock("../../referral/api/referralApi", () => ({
  postReferralPreviewCheckout: jest.fn().mockResolvedValue(null),
}));

import { useBookingPromo } from "../hooks/useBookingPromo";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(args: Partial<Parameters<typeof useBookingPromo>[0]> = {}) {
  let current!: ReturnType<typeof useBookingPromo>;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Probe() {
    current = useBookingPromo({
      visible: false,
      bookingType: "scheduled",
      trainerId: "t1",
      expectedPrice: 40,
      ...args,
    });
    return null;
  }
  act(() => {
    TestRenderer.create(
      React.createElement(QueryClientProvider, { client }, React.createElement(Probe))
    );
  });
  return () => current;
}

beforeEach(() => {
  mockPost.mockReset();
  mockGet.mockReset().mockResolvedValue({ data: { data: [] } });
});

describe("useBookingPromo", () => {
  it("falls back to the session price when no promo is applied", () => {
    const get = render({ expectedPrice: 40 });
    expect(get().payableAmount).toBe(40);
    expect(get().promoDiscountAmount).toBe(0);
  });

  it("asks for a code before calling the API", async () => {
    const get = render();
    await act(async () => void (await get().handleApplyPromo("")));
    expect(get().couponError).toBe("Please enter a promo code.");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("ignores a press event passed as the code (onPress={handleApplyPromo})", async () => {
    const get = render();
    const pressEvent = { nativeEvent: {}, target: 1 } as unknown as string;
    await act(async () => void (await get().handleApplyPromo(pressEvent)));
    expect(get().couponError).toBe("Please enter a promo code.");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("rejects codes over 50 characters without calling the API", async () => {
    const get = render();
    await act(async () => void (await get().handleApplyPromo("x".repeat(51))));
    expect(get().couponError).toBe("Promo code cannot exceed 50 characters.");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("applies a valid promo and exposes discount and payable amount", async () => {
    mockPost.mockResolvedValue({
      data: { valid: true, discount_amount: 10, final_amount: 30, sponsor_type: "platform" },
    });
    const get = render({ bookingType: "instant", expectedPrice: 40 });
    await act(async () => void (await get().handleApplyPromo("SAVE10")));
    expect(mockPost).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ code: "SAVE10", booking_type: "instant", amount: 40, trainer_id: "t1" })
    );
    expect(get().promoResult?.valid).toBe(true);
    expect(get().promoDiscountAmount).toBe(10);
    expect(get().payableAmount).toBe(30);
    expect(get().promoSponsorType).toBe("platform");
    expect(get().couponError).toBe("");
  });

  it("shows the server reason for an invalid promo and keeps the full price", async () => {
    mockPost.mockResolvedValue({ data: { valid: false, reason: "Expired code" } });
    const get = render({ expectedPrice: 40 });
    await act(async () => void (await get().handleApplyPromo("OLD")));
    expect(get().promoResult).toBeNull();
    expect(get().couponError).toBe("Expired code");
    expect(get().payableAmount).toBe(40);
  });

  it("surfaces a network failure as an error and clears any promo", async () => {
    mockPost.mockRejectedValue(new Error("Network Error"));
    const get = render();
    await act(async () => void (await get().handleApplyPromo("ANY")));
    expect(get().promoResult).toBeNull();
    expect(get().couponError).not.toBe("");
  });

  it("removing a promo restores the price, and reset clears everything", async () => {
    mockPost.mockResolvedValue({ data: { valid: true, discount_amount: 5, final_amount: 35 } });
    const get = render({ expectedPrice: 40 });
    await act(async () => void (await get().handleApplyPromo("FIVE")));
    expect(get().payableAmount).toBe(35);
    act(() => get().handleRemovePromo());
    expect(get().payableAmount).toBe(40);
    expect(get().couponCode).toBe("");

    await act(async () => void (await get().handleApplyPromo("FIVE")));
    act(() => get().resetPromo());
    expect(get().promoResult).toBeNull();
    expect(get().couponCode).toBe("");
    expect(get().promoValidating).toBe(false);
  });

  it("clearPromoResult (session length changed) drops the promo but keeps the typed code", async () => {
    mockPost.mockResolvedValue({ data: { valid: true, discount_amount: 5, final_amount: 35 } });
    const get = render({ expectedPrice: 40 });
    await act(async () => void (await get().handleApplyPromo("FIVE")));
    act(() => get().clearPromoResult());
    expect(get().promoResult).toBeNull();
    expect(get().couponCode).toBe("FIVE");
  });

  it("does not let a refused code travel on with the booking", async () => {
    mockPost.mockResolvedValue({ data: { valid: false, reason: "Promo code not found" } });
    const get = render();
    act(() => get().setCouponCode("NOPE123"));
    let ok = true;
    await act(async () => {
      ok = await get().settlePromo();
    });
    expect(ok).toBe(false);
    expect(get().couponError).toBe("Promo code not found");
    // Continue a second time: the user has seen the refusal, so go on without the code.
    await act(async () => {
      ok = await get().settlePromo();
    });
    expect(ok).toBe(true);
    expect(get().couponCode).toBe("");
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("applies a typed code on continue, and skip drops one that was never applied", async () => {
    mockPost.mockResolvedValue({ data: { valid: true, discount_amount: 5, final_amount: 35 } });
    const get = render();
    act(() => get().setCouponCode("SAVE5"));
    act(() => get().dropUnappliedPromo());
    expect(get().couponCode).toBe("");
    act(() => get().setCouponCode("SAVE5"));
    await act(async () => void (await get().settlePromo()));
    expect(get().promoResult?.valid).toBe(true);
    act(() => get().dropUnappliedPromo());
    expect(get().couponCode).toBe("SAVE5");
  });
});
