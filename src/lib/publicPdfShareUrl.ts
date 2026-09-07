/**
 * Build a shareable HTTPS PDF URL (CDN / app origin), never a raw S3 host.
 * Bare keys and S3 URLs are rewritten to data.netqwix.com so recipients get a
 * proper link; the object key (internal path) is unchanged.
 *
 * Jest-safe: no expo/env imports.
 */

import { dataCdnUrl } from "./imageUtils";
import { mediaCdnHostname } from "../config/mediaBases";
import { s3KeyFromMediaUri } from "./pdfPathUtils";

const DEFAULT_WEB_ORIGIN = "https://netqwix.com";
const S3_HOST_RE = /netqwix-(prod|staging)\.s3[.-]/i;

/** Pretty app URL when we have a report / plan id (path resolved server-side). */
export function gamePlanShareUrl(
  planId: string,
  webOrigin: string = DEFAULT_WEB_ORIGIN
): string {
  const origin = String(webOrigin || DEFAULT_WEB_ORIGIN).replace(/\/+$/, "");
  return `${origin}/game-plans/${encodeURIComponent(planId)}`;
}

/**
 * Public HTTPS URL for a stored PDF key or existing media URL.
 * Returns null for local file:// / content:// (caller should share the file).
 */
export function publicPdfShareUrl(uriOrKey: string | null | undefined): string | null {
  const raw = String(uriOrKey ?? "").trim();
  if (!raw) return null;
  if (raw.startsWith("file://") || raw.startsWith("content://") || raw.startsWith("data:")) {
    return null;
  }
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    try {
      const u = new URL(raw);
      if (u.hostname === "netqwix.com" || u.hostname === "www.netqwix.com") {
        return `${u.origin}${u.pathname}`;
      }
      if (u.hostname === mediaCdnHostname() || u.hostname === "data.netqwix.com" || u.hostname === "data-staging.netqwix.com") {
        return dataCdnUrl(u.pathname.replace(/^\/+/, ""));
      }
      if (S3_HOST_RE.test(u.hostname)) {
        const key = u.pathname.replace(/^\/+/, "");
        return key ? dataCdnUrl(key) : null;
      }
    } catch {
      /* fall through to key parse */
    }
  }
  const key = s3KeyFromMediaUri(raw);
  if (!key) return null;
  return dataCdnUrl(key);
}
