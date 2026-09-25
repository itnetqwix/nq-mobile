import {
  awaitRecordingFinalize,
  runLeaveThenRecordingFinalize,
} from "../recordingFinalizeOnExit";

describe("awaitRecordingFinalize", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("waits for finalize to complete", async () => {
    let done = false;
    const p = awaitRecordingFinalize(async () => {
      done = true;
    });
    await p;
    expect(done).toBe(true);
  });

  it("proceeds after timeout even if finalize hangs", async () => {
    const p = awaitRecordingFinalize(
      () =>
        new Promise<void>(() => {
          /* never resolves */
        }),
      1000
    );
    jest.advanceTimersByTime(1000);
    await p;
    expect(true).toBe(true);
  });

  it("swallows finalize errors", async () => {
    await expect(
      awaitRecordingFinalize(async () => {
        throw new Error("upload failed");
      })
    ).resolves.toBeUndefined();
  });
});

describe("runLeaveThenRecordingFinalize", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("opens leave UI before awaiting recording finalize", async () => {
    const order: string[] = [];
    runLeaveThenRecordingFinalize({
      openLeaveOrExit: () => {
        order.push("leave");
      },
      finalizeRecording: async () => {
        order.push("finalize-start");
        await new Promise<void>((resolve) => setTimeout(resolve, 500));
        order.push("finalize-done");
      },
    });
    // Leave is sync; finalize is scheduled on a microtask (never blocks leave UI).
    expect(order).toEqual(["leave"]);
    await Promise.resolve();
    expect(order[0]).toBe("leave");
    expect(order).toContain("finalize-start");
    expect(order.indexOf("leave")).toBeLessThan(order.indexOf("finalize-start"));
  });
});
