import type { ChatMessage } from "../chatMessageModel";
import { upsertMessage } from "../chatMessageUpsert";

const msg = (id: string, minute: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  _id: id,
  senderId: "me",
  receiverId: "you",
  content: id,
  type: "text",
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  ...extra,
});

describe("upsertMessage", () => {
  it("appends a new message", () => {
    expect(upsertMessage([msg("a", 1)], msg("b", 2)).map((m) => m._id)).toEqual(["a", "b"]);
  });

  it("turns the optimistic bubble into the real message in place (no duplicate)", () => {
    const list = [msg("a", 1), msg("temp_x", 2, { status: "sending", pending: true })];
    const out = upsertMessage(list, { ...msg("srv1", 2), clientMessageId: "temp_x", status: "sent" });
    expect(out.map((m) => m._id)).toEqual(["a", "srv1"]);
    expect(out[1].pending).toBe(false);
    expect(out[1].status).toBe("sent");
  });

  it("is idempotent for a repeated socket event", () => {
    const once = upsertMessage([msg("a", 1)], msg("b", 2));
    expect(upsertMessage(once, msg("b", 2))).toHaveLength(2);
  });

  it("never downgrades delivery status", () => {
    const list = [msg("a", 1, { status: "read" })];
    expect(upsertMessage(list, msg("a", 1, { status: "delivered" }))[0].status).toBe("read");
  });

  it("places backlog messages chronologically", () => {
    const out = upsertMessage([msg("a", 1), msg("c", 3)], msg("b", 2));
    expect(out.map((m) => m._id)).toEqual(["a", "b", "c"]);
  });

  it("removes a message deleted for everyone", () => {
    const out = upsertMessage([msg("a", 1), msg("b", 2)], { ...msg("a", 1), deletedForAll: true });
    expect(out.map((m) => m._id)).toEqual(["b"]);
  });

  it("applies edits from the server copy", () => {
    const out = upsertMessage([msg("a", 1)], msg("a", 1, { content: "edited", editedAt: "2026-01-01T00:05:00Z" }));
    expect(out[0].content).toBe("edited");
  });
});
