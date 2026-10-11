/** Matrix: R2 — report payload parsing */
import {
  mergeReportScreenshotItems,
  normalizeReportImageKeys,
  parseReportScreenshotItems,
  reportScreenshotPreviewUrls,
  toReportDataPayload,
} from "../reportDataUtils";

describe("reportDataUtils", () => {
  it("normalizes legacy string keys", () => {
    expect(normalizeReportImageKeys(["file-a.jpg", "file-b.jpg"])).toEqual([
      "file-a.jpg",
      "file-b.jpg",
    ]);
  });

  it("parses objects with title and description", () => {
    const items = parseReportScreenshotItems([
      { imageUrl: "k1", title: "Forehand", description: "Contact point" },
      { name: "k2", description: "Follow through" },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      imageUrl: "k1",
      title: "Forehand",
      description: "Contact point",
    });
    expect(items[1].imageUrl).toBe("k2");
  });

  it("builds create payload", () => {
    const payload = toReportDataPayload([
      { imageUrl: "a", title: "", description: "note" },
    ]);
    expect(payload[0].description).toBe("note");
  });

  it("resolves bare report keys via data CDN", async () => {
    const { primary, fallback } = reportScreenshotPreviewUrls("file-123.jpg");
    const url = primary;
    expect(url).toContain("data.netqwix.com");
    expect(url).toContain("file-123.jpg");
    expect(fallback).toContain("s3.us-east-2.amazonaws.com");
  });

  it("merges late upload keys without duplicating report items", () => {
    expect(
      mergeReportScreenshotItems(
        [{ imageUrl: "game-plan-screenshots/trainer/session/frame.jpg", title: "Point" }],
        ["frame.jpg", "frame-2.jpg"]
      )
    ).toEqual([
      {
        imageUrl: "game-plan-screenshots/trainer/session/frame.jpg",
        title: "Point",
      },
      { imageUrl: "frame-2.jpg", title: "", description: "" },
    ]);
  });
});