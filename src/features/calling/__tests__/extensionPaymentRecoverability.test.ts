import { shouldCancelExtensionOnPaymentFailure } from "../../calling/extensionPaymentRecoverability";

describe("extensionPaymentRecoverability", () => {
  it("treats expired and not-found as terminal (cancel request)", () => {
    expect(shouldCancelExtensionOnPaymentFailure("Quote expired")).toBe(true);
    expect(shouldCancelExtensionOnPaymentFailure("Extension request not found")).toBe(true);
    expect(shouldCancelExtensionOnPaymentFailure("not ready for payment")).toBe(true);
  });

  it("treats transient card errors as recoverable (stay on payment step)", () => {
    expect(shouldCancelExtensionOnPaymentFailure("Your card was declined")).toBe(false);
    expect(shouldCancelExtensionOnPaymentFailure("Network request failed")).toBe(false);
    expect(shouldCancelExtensionOnPaymentFailure("Insufficient wallet balance")).toBe(false);
  });

  it("treats quote mismatch as terminal", () => {
    expect(shouldCancelExtensionOnPaymentFailure("Quote no longer matches payment amount")).toBe(true);
    expect(shouldCancelExtensionOnPaymentFailure("Please refresh checkout")).toBe(true);
  });

  it("does not cancel when extension already applied", () => {
    expect(shouldCancelExtensionOnPaymentFailure("already applied")).toBe(false);
  });
});
