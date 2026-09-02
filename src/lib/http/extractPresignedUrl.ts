/** Presigned PUT URL from axios body (`{ url }`, `{ data: { url } }`, or `{ success, url }`). */
export function extractPresignedPutUrl(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  if (typeof root.url === "string" && root.url.trim()) return root.url.trim();
  const nested = root.data;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const url = (nested as Record<string, unknown>).url;
    if (typeof url === "string" && url.trim()) return url.trim();
  }
  const result = root.result;
  if (result && typeof result === "object" && !Array.isArray(result)) {
    const url = (result as Record<string, unknown>).url;
    if (typeof url === "string" && url.trim()) return url.trim();
  }
  return null;
}

const CDN_NAMESPACED =
  /^(clips|thumbnails|pdf-plan|game-plan-screenshots|session-recordings|chat-media|cms)\//i;

function readKeyField(obj: Record<string, unknown>): string | null {
  for (const field of ["key", "filename"] as const) {
    const v = obj[field];
    if (typeof v === "string" && v.trim()) return v.trim().replace(/^\/+/, "");
  }
  return null;
}

export function extractPresignedFilename(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  const fromRoot = readKeyField(root);
  if (fromRoot) return fromRoot;
  const nested = root.data;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return readKeyField(nested as Record<string, unknown>);
  }
  return null;
}

/** Recover storage object key from a presigned PUT URL (keep CDN namespaces). */
export function extractObjectKeyFromPresignedUrl(
  uploadUrl: string
): string | null {
  try {
    const pathname = decodeURIComponent(
      new URL(uploadUrl).pathname
    ).replace(/^\/+/, "");
    if (!pathname) return null;
    if (CDN_NAMESPACED.test(pathname)) return pathname;
    const slash = pathname.indexOf("/");
    if (slash > 0) {
      const afterBucket = pathname.slice(slash + 1);
      if (CDN_NAMESPACED.test(afterBucket)) return afterBucket;
    }
    const last = pathname.split("/").filter(Boolean).pop();
    return last || null;
  } catch {
    return null;
  }
}

export function resolvePresignedObjectKey(
  body: unknown,
  uploadUrl?: string | null
): string | null {
  return (
    extractPresignedFilename(body) ??
    (uploadUrl ? extractObjectKeyFromPresignedUrl(uploadUrl) : null)
  );
}
