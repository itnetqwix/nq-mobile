const mockPlatform = { OS: "ios" as string };
jest.mock("react-native", () => ({ Platform: mockPlatform }));

import { canPurchaseLockerPlans, purchaseProvider } from "../storePolicy";

describe("canPurchaseLockerPlans (App Store 3.1.1)", () => {
  it("blocks locker plan purchases on iOS (no Apple IAP)", () => {
    mockPlatform.OS = "ios";
    expect(canPurchaseLockerPlans()).toBe(false);
  });

  it("allows iOS purchases only when EXPO_PUBLIC_IOS_PLAN_PURCHASE=true", () => {
    mockPlatform.OS = "ios";
    process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE = "true";
    expect(canPurchaseLockerPlans()).toBe(true);
    delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
    expect(canPurchaseLockerPlans()).toBe(false);
  });

  it("keeps Stripe checkout on Android", () => {
    mockPlatform.OS = "android";
    expect(canPurchaseLockerPlans()).toBe(true);
  });
});

describe("purchaseProvider seam", () => {
  it("is stripe where plans can be sold and none on iOS App Store builds", () => {
    mockPlatform.OS = "android";
    expect(purchaseProvider()).toBe("stripe");
    mockPlatform.OS = "ios";
    expect(purchaseProvider()).toBe("none");
  });
});
