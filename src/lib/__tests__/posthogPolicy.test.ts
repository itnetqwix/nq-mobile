import { isSensitiveScreen, shouldRecord } from "../posthogPolicy";

describe("posthogPolicy", () => {
  it("pauses on private conversations and money screens", () => {
    for (const name of ["Chats", "ArchivedChats", "WalletTopUp", "WalletPaymentMethods", "StoragePlan"]) {
      expect(isSensitiveScreen(name)).toBe(true);
    }
  });

  it("records ordinary screens", () => {
    for (const name of ["Home", "TrainerProfile", "Capture", null, undefined]) {
      expect(isSensitiveScreen(name)).toBe(false);
    }
  });

  it("never records during a live lesson, even on an ordinary screen", () => {
    expect(shouldRecord({ lessonActive: true, screen: "Home" })).toBe(false);
    expect(shouldRecord({ lessonActive: false, screen: "Home" })).toBe(true);
    expect(shouldRecord({ lessonActive: false, screen: "Chats" })).toBe(false);
  });
});
