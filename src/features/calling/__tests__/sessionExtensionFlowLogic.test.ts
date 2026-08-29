import {
  extensionDismissPrompt,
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
