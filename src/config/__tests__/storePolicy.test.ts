const mockPlatform = { OS: "ios" as string };
jest.mock("react-native", () => ({ Platform: mockPlatform }));

import { canPurchaseLockerPlans } from "../storePolicy";

describe("canPurchaseLockerPlans (App Store 3.1.1)", () => {
  it("blocks locker plan purchases on iOS (no Apple IAP)", () => {
    mockPlatform.OS = "ios";
    expect(canPurchaseLockerPlans()).toBe(false);
  });

  it("keeps Stripe checkout on Android", () => {
    mockPlatform.OS = "android";
    expect(canPurchaseLockerPlans()).toBe(true);
  });
});
