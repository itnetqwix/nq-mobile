import {
  DEFAULT_WITHDRAW_STEP_UP_MINOR,
  parseWithdrawAmountDollars,
  resolveTrainerPayoutUi,
  validateBankWithdrawPrereq,
  withdrawRequiresPin,
} from "../walletWithdrawFlowLogic";

describe("walletWithdrawFlowLogic", () => {
  describe("withdrawRequiresPin", () => {
    it("requires PIN at or above default $100 threshold", () => {
      expect(withdrawRequiresPin(9_999)).toBe(false);
      expect(withdrawRequiresPin(10_000)).toBe(true);
      expect(withdrawRequiresPin(50_000)).toBe(true);
    });

    it("respects custom step-up threshold from wallet config", () => {
      expect(withdrawRequiresPin(4_999, { stepUpThresholdMinor: 5_000 })).toBe(false);
      expect(withdrawRequiresPin(5_000, { stepUpThresholdMinor: 5_000 })).toBe(true);
    });
  });

  describe("parseWithdrawAmountDollars", () => {
    it("converts valid dollar input to minor units", () => {
      expect(parseWithdrawAmountDollars("100")).toBe(10_000);
      expect(parseWithdrawAmountDollars("1.50")).toBe(150);
    });

    it("rejects invalid or sub-minimum amounts", () => {
      expect(parseWithdrawAmountDollars("")).toBeNull();
      expect(parseWithdrawAmountDollars("abc")).toBeNull();
      expect(parseWithdrawAmountDollars("0.50")).toBeNull();
      expect(parseWithdrawAmountDollars("0")).toBeNull();
    });
  });

  describe("validateBankWithdrawPrereq", () => {
    it("blocks bank withdraw when Stripe Connect is incomplete", () => {
      expect(validateBankWithdrawPrereq(false)).toMatch(/Connect your bank/i);
    });

    it("allows bank withdraw when Connect is complete or unknown", () => {
      expect(validateBankWithdrawPrereq(true)).toBeNull();
      expect(validateBankWithdrawPrereq(undefined)).toBeNull();
    });
  });

  it("uses backend-aligned default step-up threshold", () => {
    expect(DEFAULT_WITHDRAW_STEP_UP_MINOR).toBe(10_000);
  });

  describe("resolveTrainerPayoutUi", () => {
    it("asks for Connect when bank is not ready", () => {
      expect(resolveTrainerPayoutUi({})).toBe("connect");
      expect(resolveTrainerPayoutUi({ bankPayoutReady: false })).toBe("connect");
    });

    it("stays on preference-only when bank is ready but manual withdraw is off", () => {
      expect(resolveTrainerPayoutUi({ bankPayoutReady: true })).toBe("stay");
    });

    it("shows withdraw when Connect payouts and self-withdraw are both on", () => {
      expect(
        resolveTrainerPayoutUi({ bankPayoutReady: true, withdrawEnabled: true })
      ).toBe("withdraw");
    });
  });
});
