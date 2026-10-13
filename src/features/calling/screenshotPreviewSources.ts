/**
 * Ordered image sources for a screenshot tile.
 *
 * attempt 0: the photo kept on this device, then the CDN URL, then the direct-bucket URL.
 * attempt > 0 (auto retry after every source failed): remote only, with a cache-busting query so
 * a CDN/negative-cache miss from a moment ago isn't served again.
 */

export type PreviewSourceInput = {
  localUri?: string | null;
  uri?: string | null;
  fallbackUri?: string | null;
  attempt?: number;
};

export const PREVIEW_RETRY_DELAYS_MS = [1500, 3500, 7000] as const;

function bust(url: string, attempt: number): string {
  if (!/^https?:\/\//i.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}nq_retry=${attempt}`;
}

export function buildPreviewSources({
  localUri,
  uri,
  fallbackUri,
  attempt = 0,
}: PreviewSourceInput): string[] {
  const out: string[] = [];
  const push = (u?: string | null) => {
    const v = String(u ?? "").trim();
    if (v && !out.includes(v)) out.push(v);
  };
  if (attempt === 0) push(localUri);
  for (const remote of [uri, fallbackUri]) {
    const v = String(remote ?? "").trim();
    if (v) push(attempt > 0 ? bust(v, attempt) : v);
  }
  return out;
}
