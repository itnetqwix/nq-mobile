/** Best-effort recording upload gate before leaving the meeting (web parity: 20s cap). */
export async function awaitRecordingFinalize(
  finalize: () => void | Promise<void>,
  timeoutMs = 20_000
): Promise<void> {
  try {
    await Promise.race([
      Promise.resolve().then(() => finalize()),
      new Promise<void>((resolve) => {
        setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    /* leave must proceed even if finalize fails */
  }
}
