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
 * Upload `[0, totalBytes)` as fixed-size parts, `concurrency` at a time, each
 * part retried. Only one batch of parts is read into memory at once.
 */
export async function uploadAllParts(opts: {
  totalBytes: number;
  partBytes: number;
  concurrency?: number;
  attempts?: number;
  retryDelayMs?: number;
  uploadPart: (partNumber: number, start: number, end: number) => Promise<UploadedPart>;
}): Promise<UploadedPart[]> {
  const concurrency = Math.max(1, opts.concurrency ?? 3);
  const totalParts = Math.max(1, Math.ceil(opts.totalBytes / opts.partBytes));
  const parts: UploadedPart[] = [];
  for (let first = 1; first <= totalParts; first += concurrency) {
    const batch: Promise<UploadedPart>[] = [];
    for (let n = first; n < first + concurrency && n <= totalParts; n += 1) {
      const start = (n - 1) * opts.partBytes;
      const end = Math.min(start + opts.partBytes, opts.totalBytes);
      batch.push(
        withRetry(
          () => opts.uploadPart(n, start, end),
          opts.attempts ?? 3,
          opts.retryDelayMs ?? 800
        )
      );
    }
    parts.push(...(await Promise.all(batch)));
  }
  return parts.sort((a, b) => a.PartNumber - b.PartNumber);
}
