import {
  dataCdnUrl as buildDataCdnUrl,
  MEDIA_CDN_BASE_SLASH,
  mediaCdnHostname,
  rewriteMediaUrlToConfiguredEnv,
  s3ProdUrl,
} from "../config/mediaBases";

function trimKey(url?: string | null): string {
  if (!url) return "";
  return String(url).trim();
}

/** Build data CDN URL for a stored key. */
export function dataCdnUrl(key: string): string {
  return buildDataCdnUrl(key);
}

export { s3ProdUrl };

/**
 * Resolve stored asset keys to a fetchable URL (CDN, S3 bucket, or passthrough).
 */
export function getS3ImageUrl(url?: string | null): string {
  return getProfileImageUrl(url);
}

export function getProfileImageUrl(url?: string | null): string {
  const raw = trimKey(url);
  if (!raw) return "";
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("file://")
  ) {
    return rewriteMediaUrlToConfiguredEnv(raw);
  }
  if (raw.startsWith("//")) {
    return rewriteMediaUrlToConfiguredEnv(`https:${raw}`);
  }
  const cdnHost = mediaCdnHostname();
  if (raw.startsWith(`${cdnHost}/`)) {
    return `https://${raw}`;
  }
  if (raw.startsWith("data.netqwix.com/") || raw.startsWith("data-staging.netqwix.com/")) {
    return rewriteMediaUrlToConfiguredEnv(`https://${raw}`);
  }
  if (raw.startsWith("/")) {
    return dataCdnUrl(raw);
  }
  return dataCdnUrl(raw);
}

export function getProfileImageUrlFallback(url?: string | null): string {
  const raw = trimKey(url);
  if (!raw || raw.startsWith("http://") || raw.startsWith("https://")) {
    return "";
  }
  const primary = getProfileImageUrl(raw);
  if (primary.startsWith(MEDIA_CDN_BASE_SLASH)) {
    return s3ProdUrl(raw.replace(/^\//, ""));
  }
  return "";
}

/** @deprecated Use {@link getProfileImageUrl} */
export function getImageUrl(url?: string | null): string {
  return getProfileImageUrl(url);
}
