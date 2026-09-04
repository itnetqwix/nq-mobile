import { awaitRecordingFinalize } from "../recordingFinalizeOnExit";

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
