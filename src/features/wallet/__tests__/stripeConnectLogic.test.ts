import {
  parseStripeConnectMessage,
  parseStripeVerificationEnvelope,
  stripeConnectStatusLabel,
} from "../stripeConnectLogic";

describe("parseStripeConnectMessage", () => {
  it("marks complete when verification succeeded", () => {
    const r = parseStripeConnectMessage("Stripe verification completed successfully.");
    expect(r.complete).toBe(true);
    expect(r.payoutReady).toBe(true);
  });

  it("marks incomplete when message says not completed", () => {
    const r = parseStripeConnectMessage("Stripe verification not completed.");
    expect(r.complete).toBe(false);
  });
});

describe("parseStripeVerificationEnvelope", () => {
  it("reads payoutReady from API result", () => {
    const r = parseStripeVerificationEnvelope({
      data: {
        result: { payoutReady: true, userInfo: {} },
        message: "User KYC completed successfully",
      },
    });
    expect(r.payoutReady).toBe(true);
    expect(r.complete).toBe(true);
  });

  it("surfaces verification_incomplete reason", () => {
    const r = parseStripeVerificationEnvelope({
      data: {
        result: { payoutReady: false, reason: "verification_incomplete" },
        message: "User KYC not completed successfully",
      },
    });
    expect(r.payoutReady).toBe(false);
    expect(r.reason).toBe("verification_incomplete");
    expect(stripeConnectStatusLabel(r)).toMatch(/verifying/i);
  });
});
