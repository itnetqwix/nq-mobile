import { mergeOutgoingStatus } from "../chatDeliveryState";

describe("chatDeliveryState", () => {
  it("only upgrades delivery status forward", () => {
    expect(mergeOutgoingStatus("sent", "delivered")).toBe("delivered");
    expect(mergeOutgoingStatus("delivered", "read")).toBe("read");
    expect(mergeOutgoingStatus("read", "delivered")).toBe("read");
  });

  it("preserves failed status", () => {
    expect(mergeOutgoingStatus("failed", "read")).toBe("failed");
    expect(mergeOutgoingStatus("sent", "failed")).toBe("failed");
  });
});
