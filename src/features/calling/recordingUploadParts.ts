/** Pure multipart scheduling for session recording uploads (no native deps — unit-tested). */

export type UploadedPart = { ETag: string; PartNumber: number };

export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  baseDelayMs = 800
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** i));
      }
    }
  }
  throw lastErr;
}

/**
 * Upload `[0, totalBytes)` as fixed-size parts with a pool of `concurrency`
 * workers, each part retried. A slow part only holds its own worker, and at
 * most `concurrency` parts are in memory at once.
 */
export async function uploadAllParts(opts: {
  totalBytes: number;
  partBytes: number;
  concurrency?: number;
  attempts?: number;
  retryDelayMs?: number;
  uploadPart: (partNumber: number, start: number, end: number) => Promise<UploadedPart>;
  onProgress?: (doneBytes: number, totalBytes: number) => void;
}): Promise<UploadedPart[]> {
  const totalParts = Math.max(1, Math.ceil(opts.totalBytes / opts.partBytes));
  const concurrency = Math.min(totalParts, Math.max(1, opts.concurrency ?? 3));
  const parts: UploadedPart[] = [];
  let next = 1;
  let doneBytes = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next <= totalParts) {
      const n = next++;
      const start = (n - 1) * opts.partBytes;
      const end = Math.min(start + opts.partBytes, opts.totalBytes);
      try {
        parts.push(
          await withRetry(
            () => opts.uploadPart(n, start, end),
            opts.attempts ?? 3,
            opts.retryDelayMs ?? 800
          )
        );
      } catch (e) {
        failed = true;
        throw e;
      }
      doneBytes += end - start;
      opts.onProgress?.(doneBytes, opts.totalBytes);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return parts.sort((a, b) => a.PartNumber - b.PartNumber);
}
