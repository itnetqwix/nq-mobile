/** Safe clip URI for expo-video + scrub — never pass null/whitespace to native. */
export function normalizeClipMediaUri(uri: unknown): string {
  if (typeof uri !== "string") return "";
  return uri.trim();
}

export function isRemoteClipMediaUri(uri: string): boolean {
  return /^https?:\/\//i.test(uri);
}

export function clipUriScheme(uri: string): string {
  return uri.includes("://") ? uri.split("://")[0]! : "none";
}
