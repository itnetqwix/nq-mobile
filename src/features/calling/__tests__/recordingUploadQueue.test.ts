import { uploadAllParts, withRetry } from "../recordingUploadParts";
import {
  PENDING_RECORDINGS_KEY,
  removePendingTake,
  resumePendingTakes,
  savePendingTake,
  updatePendingTake,
  type PendingRecordingTake,
} from "../pendingRecordingQueue";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

const take = (uri: string, createdAt = Date.now()): PendingRecordingTake => ({
  localUri: uri,
  sessions: "s1",
  trainee: "t1",
  format: "mp4",
  createdAt,
});

describe("uploadAllParts", () => {
  it("retries a failed part and returns parts in order", async () => {
    const calls: Record<number, number> = {};
    const parts = await uploadAllParts({
      totalBytes: 12,
      partBytes: 5,
      concurrency: 2,
      retryDelayMs: 1,
      uploadPart: async (n, start, end) => {
        calls[n] = (calls[n] ?? 0) + 1;
        if (n === 2 && calls[n] < 3) throw new Error("flaky");
        return { ETag: `${start}-${end}`, PartNumber: n };
      },
    });
    expect(parts).toEqual([
      { ETag: "0-5", PartNumber: 1 },
      { ETag: "5-10", PartNumber: 2 },
      { ETag: "10-12", PartNumber: 3 },
    ]);
    expect(calls[2]).toBe(3);
  });

  it("keeps other workers busy while one part is slow, within concurrency, reporting progress", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const order: number[] = [];
    const progress: number[] = [];
    const parts = await uploadAllParts({
      totalBytes: 25,
      partBytes: 5,
      concurrency: 2,
      onProgress: (done, total) => {
        expect(total).toBe(25);
        progress.push(done);
      },
      uploadPart: async (n) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, n === 1 ? 40 : 1));
        inFlight -= 1;
        order.push(n);
        return { ETag: `e${n}`, PartNumber: n };
      },
    });
    expect(maxInFlight).toBe(2);
    // Parts 2..5 finish on the second worker before slow part 1.
    expect(order).toEqual([2, 3, 4, 5, 1]);
    expect(parts.map((p) => p.PartNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(progress[progress.length - 1]).toBe(25);
  });

  it("gives up after the retry budget", async () => {
    await expect(
      withRetry(() => Promise.reject(new Error("down")), 3, 1)
    ).rejects.toThrow("down");
  });
});

describe("pending recording queue", () => {
  it("saves, dedupes by uri and removes takes", async () => {
    const storage = memoryStorage();
    await savePendingTake(take("file:///a.mp4"), storage);
    await savePendingTake(take("file:///a.mp4"), storage);
    await savePendingTake(take("file:///b.mp4"), storage);
    expect(JSON.parse(storage.map.get(PENDING_RECORDINGS_KEY)!)).toHaveLength(2);
    await removePendingTake("file:///a.mp4", storage);
    const left = JSON.parse(storage.map.get(PENDING_RECORDINGS_KEY)!);
    expect(left.map((t: PendingRecordingTake) => t.localUri)).toEqual(["file:///b.mp4"]);
  });

  it("remembers the server take id for retries, never re-adding an uploaded take", async () => {
    const storage = memoryStorage();
    await savePendingTake(take("file:///a.mp4"), storage);
    await updatePendingTake("file:///a.mp4", { takeId: "take1" }, storage);
    expect(JSON.parse(storage.map.get(PENDING_RECORDINGS_KEY)!)[0].takeId).toBe("take1");
    await removePendingTake("file:///a.mp4", storage);
    await updatePendingTake("file:///a.mp4", { takeId: "take2" }, storage);
    expect(JSON.parse(storage.map.get(PENDING_RECORDINGS_KEY)!)).toEqual([]);
  });

  it("resumes uploads, keeps failures, drops missing or expired files", async () => {
    const storage = memoryStorage();
    const now = Date.now();
    await savePendingTake(take("file:///ok.mp4", now), storage);
    await savePendingTake(take("file:///fail.mp4", now), storage);
    await savePendingTake(take("file:///gone.mp4", now), storage);
    await savePendingTake(take("file:///old.mp4", now - 8 * 24 * 3600 * 1000), storage);
    const deleted: string[] = [];

    const result = await resumePendingTakes({
      storage,
      now,
      fileExists: async (uri) => uri !== "file:///gone.mp4",
      upload: async (t) => {
        if (t.localUri === "file:///fail.mp4") throw new Error("offline");
      },
      deleteFile: async (uri) => {
        deleted.push(uri);
      },
    });

    expect(result).toEqual({ uploaded: 1, failed: 1, dropped: 2 });
    expect(deleted).toEqual(["file:///ok.mp4"]);
    const left = JSON.parse(storage.map.get(PENDING_RECORDINGS_KEY)!);
    expect(left.map((t: PendingRecordingTake) => t.localUri)).toEqual(["file:///fail.mp4"]);
  });
});
