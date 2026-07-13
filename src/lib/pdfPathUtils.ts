/**
 * Pure helpers for PDF path handling (no RN runtime — Jest-safe).
 */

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
