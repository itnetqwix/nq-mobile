import { canHandOffPlanToWeb, canPurchaseLockerPlans, purchaseProvider } from "../storePolicy";

describe("canPurchaseLockerPlans (store billing gate)", () => {
  const prevLocker = process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
  const prevIos = process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;

  afterEach(() => {
    if (prevLocker === undefined) delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
    else process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = prevLocker;
    if (prevIos === undefined) delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
    else process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE = prevIos;
  });

  it("defaults to false on store builds (no env opt-in)", () => {
    delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
    delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
    expect(canPurchaseLockerPlans()).toBe(false);
    expect(purchaseProvider()).toBe("none");
  });

  it("allows purchase when EXPO_PUBLIC_LOCKER_PLAN_PURCHASE is true", () => {
    process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = "true";
    delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
    expect(canPurchaseLockerPlans()).toBe(true);
    expect(purchaseProvider()).toBe("stripe");
  });

  it("honors legacy EXPO_PUBLIC_IOS_PLAN_PURCHASE when the new flag is unset", () => {
    delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
    process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE = "true";
    expect(canPurchaseLockerPlans()).toBe(true);
  });

  it("treats empty / false-ish values as disabled", () => {
    process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = "false";
    expect(canPurchaseLockerPlans()).toBe(false);
  });
});

describe("canHandOffPlanToWeb (signed-in web handoff)", () => {
  it("is on for Android and off for iOS and anything else", () => {
    expect(canHandOffPlanToWeb("android")).toBe(true);
    expect(canHandOffPlanToWeb("ios")).toBe(false);
    expect(canHandOffPlanToWeb("web")).toBe(false);
    expect(canHandOffPlanToWeb(undefined)).toBe(false);
  });

  it("ignores the purchase env flag: iOS never gets the link", () => {
    process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = "true";
    expect(canHandOffPlanToWeb("ios")).toBe(false);
    delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
  });
});
