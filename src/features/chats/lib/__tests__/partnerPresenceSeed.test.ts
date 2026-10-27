import { partnerPresenceSeedFromConversation } from "../partnerPresenceSeed";

describe("partnerPresenceSeedFromConversation", () => {
  it("combines socket and API isOnline and passes lastSeen", () => {
    const seed = partnerPresenceSeedFromConversation(
      {
        participants: [
          { _id: "me" },
          { _id: "them", isOnline: true, lastSeen: "2026-01-01T12:00:00.000Z" },
        ],
      },
      "me",
      () => false
    );
    expect(seed?.isOnline).toBe(true);
    expect(seed?.lastSeen).toBe("2026-01-01T12:00:00.000Z");
  });

  it("returns undefined when no other participant", () => {
    expect(
      partnerPresenceSeedFromConversation({ participants: [{ _id: "me" }] }, "me", () => true)
    ).toBeUndefined();
  });
});
