/** Best-effort recording finalize/upload while leave UI already proceeds (web parity: 20s cap). */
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

/**
 * Web parity: open leave / drop media first; never gate exit UI on recording upload.
 * Finalize runs in the background under the same timeout race.
 */
export function runLeaveThenRecordingFinalize(args: {
  openLeaveOrExit: () => void;
  finalizeRecording: () => void | Promise<void>;
}): void {
  args.openLeaveOrExit();
  void awaitRecordingFinalize(args.finalizeRecording);
}
