import {
  extensionCancelFailureMessage,
  extensionDismissPrompt,
  extensionReasonCopy,
  isTerminalExtensionPhase,
  phaseFromExtensionStatus,
  shouldApplyPendingExtensionSync,
  shouldRehydrateExtensionFromSync,
  stripeCancelExtensionMessage,
} from "../sessionExtensionFlowLogic";

describe("sessionExtensionFlowLogic", () => {
  it("maps server status to UI phase", () => {
    expect(phaseFromExtensionStatus("pending")).toBe("awaiting_trainer");
    expect(phaseFromExtensionStatus("accepted")).toBe("awaiting_payment");
    expect(phaseFromExtensionStatus("accepted", { paying: true })).toBe("paying");
    expect(phaseFromExtensionStatus("paid")).toBe("applied");
    expect(phaseFromExtensionStatus("rejected")).toBe("rejected");
    expect(phaseFromExtensionStatus("cancelled")).toBe("cancelled");
    expect(phaseFromExtensionStatus("expired")).toBe("expired");
  });

  it("identifies terminal phases", () => {
    expect(isTerminalExtensionPhase("applied")).toBe(true);
    expect(isTerminalExtensionPhase("awaiting_payment")).toBe(false);
    expect(isTerminalExtensionPhase("error")).toBe(true);
  });

  it("surfaces dismiss prompts for payment and trainer-wait phases", () => {
    expect(extensionDismissPrompt("awaiting_payment")?.title).toBe("Cancel extension?");
    expect(extensionDismissPrompt("paying")?.body).toMatch(/paused for 60 seconds/i);
    expect(extensionDismissPrompt("awaiting_trainer")?.body).toMatch(/keeps running/);
    expect(extensionDismissPrompt("idle")).toBeNull();
  });

  it("describes stripe cancel impact on paused timer", () => {
    expect(stripeCancelExtensionMessage()).toMatch(/stays paused/i);
  });

  it("rehydrates from sync when idle or mid-flow", () => {
    expect(
      shouldRehydrateExtensionFromSync({
        pendingRequestId: null,
        currentPhase: "idle",
        syncRequestId: "req-1",
      })
    ).toBe(true);
    expect(
      shouldRehydrateExtensionFromSync({
        pendingRequestId: "req-2",
        currentPhase: "awaiting_payment",
        syncRequestId: "req-1",
      })
    ).toBe(false);
    expect(
      shouldRehydrateExtensionFromSync({
        pendingRequestId: "req-1",
        currentPhase: "applied",
        syncRequestId: "req-1",
      })
    ).toBe(false);
  });

  it("skips stale sync after user dismissed a request", () => {
    const dismissed = new Set(["req-1"]);
    expect(
      shouldApplyPendingExtensionSync({
        pendingRequestId: null,
        currentPhase: "idle",
        syncRequestId: "req-1",
        dismissedRequestIds: dismissed,
      })
    ).toBe(false);
    expect(
      shouldApplyPendingExtensionSync({
        pendingRequestId: null,
        currentPhase: "idle",
        syncRequestId: "req-2",
        dismissedRequestIds: dismissed,
      })
    ).toBe(true);
  });
});

describe("extensionReasonCopy", () => {
  it("never shows a raw server code", () => {
    expect(extensionReasonCopy("payment_window_elapsed", "x")).toContain("payment window");
    expect(extensionReasonCopy("trainer_offline_timeout", "x", "Expert")).toBe(
      "Expert didn't respond in time."
    );
    expect(extensionReasonCopy("reconcile_expired", "x")).not.toContain("reconcile");
  });

  it("falls back for unknown or empty codes", () => {
    expect(extensionReasonCopy("brand_new_code", "Extension expired.")).toBe("Extension expired.");
    expect(extensionReasonCopy("extension_expired:db_blip", "Fallback")).toBe("Fallback");
    expect(extensionReasonCopy("", "Fallback")).toBe("Fallback");
    expect(extensionReasonCopy(null, "Fallback")).toBe("Fallback");
  });

  it("passes a readable sentence through", () => {
    expect(extensionReasonCopy("Coach has a lesson at 5:00 PM.", "Fallback")).toBe(
      "Coach has a lesson at 5:00 PM."
    );
  });
});

describe("extensionCancelFailureMessage", () => {
  it("offline: says there is no connection (the request is still open)", () => {
    expect(extensionCancelFailureMessage(new Error("Network Error"))).toContain("No connection");
  });

  it("server refused (e.g. payment in progress): shows the server's reason", () => {
    expect(
      extensionCancelFailureMessage({
        response: { data: { error: "Payment is in progress. Try again in a moment." } },
      })
    ).toBe("Payment is in progress. Try again in a moment.");
  });

  it("server error with no message: generic retry copy", () => {
    expect(extensionCancelFailureMessage({ response: { data: {} } })).toContain("Try again");
  });
});
