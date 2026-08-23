import { computeWalletPaymentOption } from "../walletPaymentOptionLogic";

describe("computeWalletPaymentOption", () => {
  it("allows wallet pay when balance covers price", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 40,
      availableDollars: 50,
      walletPayEnabled: true,
    });
    expect(r.canPayWithWallet).toBe(true);
    expect(r.shortfall).toBe(0);
  });

  it("computes shortfall when balance is insufficient", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 80,
      availableDollars: 30,
      walletPayEnabled: true,
    });
    expect(r.canPayWithWallet).toBe(false);
    expect(r.shortfall).toBe(50);
  });

  it("requires PIN setup when step-up applies but no PIN exists", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 100,
      availableDollars: 200,
      walletPayEnabled: true,
      stepUpThresholdMinor: 5000,
      pinSet: false,
    });
    expect(r.requiresPinStepUp).toBe(true);
    expect(r.needsPinSetup).toBe(true);
    expect(r.needsPin).toBe(false);
  });

  it("requires PIN setup for any wallet pay when no PIN exists", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 25,
      availableDollars: 50,
      walletPayEnabled: true,
      pinSet: false,
    });
    expect(r.needsPinSetup).toBe(true);
    expect(r.needsPin).toBe(false);
  });

  it("requires PIN for payments at or above step-up threshold", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 100,
      availableDollars: 200,
      walletPayEnabled: true,
      stepUpThresholdMinor: 10000,
      pinSet: true,
    });
    expect(r.needsPin).toBe(true);
  });

  it("uses wallet portion for mixed-pay PIN step-up", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 120,
      availableDollars: 40,
      walletPayEnabled: true,
      stepUpThresholdMinor: 5000,
      pinSet: true,
      pinCheckDollars: 40,
    });
    expect(r.requiresPinStepUp).toBe(false);
    expect(r.needsPin).toBe(false);
  });

  it("disables wallet pay when feature flag off", () => {
    const r = computeWalletPaymentOption({
      priceDollars: 40,
      availableDollars: 100,
      walletPayEnabled: false,
    });
    expect(r.canPayWithWallet).toBe(false);
  });
});
