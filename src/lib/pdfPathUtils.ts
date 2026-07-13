/**
 * Pure helpers for PDF path handling (no RN runtime — Jest-safe).
 */

/** Extract bare S3 object key from a stored key or public URL. */
export function s3KeyFromMediaUri(uri: string): string | null {
  const raw = String(uri ?? "").trim();
  if (
    !raw ||
    raw.startsWith("file://") ||
    raw.startsWith("data:") ||
    raw.startsWith("content://")
  ) {
    return null;
  }
  // Absolute local paths must never be treated as S3 keys (would download AccessDenied XML).
  if (raw.startsWith("/") || /^[A-Za-z]:[\\/]/.test(raw)) {
    return null;
  }
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    try {
      const pathname = new URL(raw).pathname.replace(/^\/+/, "");
      return pathname || null;
    } catch {
      return null;
    }
  }
  return raw.replace(/^\/+/, "") || null;
}

/** iOS WKWebView needs a directory for allowingReadAccessToURL. */
export function pdfReadAccessDirectoryFromFileUri(
  fileUri: string,
  fallbackDir?: string | null
): string | undefined {
  const uri = String(fileUri ?? "").trim();
  if (!uri.startsWith("file://")) return fallbackDir ?? undefined;
  const withoutScheme = uri.slice("file://".length);
  const slash = withoutScheme.lastIndexOf("/");
  if (slash <= 0) return fallbackDir ?? undefined;
  return `file://${withoutScheme.slice(0, slash + 1)}`;
}
