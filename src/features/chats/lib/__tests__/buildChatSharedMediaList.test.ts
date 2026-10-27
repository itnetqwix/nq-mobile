import { buildChatSharedMediaList } from "../chatMediaUtils";

describe("buildChatSharedMediaList", () => {
  it("includes images, files, and game plan system cards", () => {
    const rows = buildChatSharedMediaList([
      {
        _id: "1",
        type: "text",
        content: "hello",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        _id: "2",
        type: "image",
        mediaUrl: "chat-media/u/photo.jpg",
        createdAt: "2026-01-02T00:00:00.000Z",
      },
      {
        _id: "3",
        type: "file",
        content: "Plan.pdf",
        mediaUrl: "chat-media/u/plan.pdf",
        createdAt: "2026-01-03T00:00:00.000Z",
      },
      {
        _id: "4",
        type: "system",
        content: "",
        createdAt: "2026-01-04T00:00:00.000Z",
        meta: { kind: "game_plan", sessionId: "sess1", title: "Serve practice" },
      },
    ]);

    expect(rows.map((r) => r.kind)).toEqual(["game_plan", "file", "image"]);
    expect(rows[0].sessionId).toBe("sess1");
    expect(rows[0].title).toBe("Serve practice");
    expect(rows[1].title).toBe("Plan.pdf");
  });
});
