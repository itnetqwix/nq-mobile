const PROD_CDN = "https://data.netqwix.com";
const STAGING_CDN = "https://data-staging.netqwix.com";
const PROD_BUCKET = "https://netqwix-prod.s3.us-east-2.amazonaws.com";
const STAGING_BUCKET = "https://netqwix-staging.s3.us-east-2.amazonaws.com";
const DEFAULT_API_BASE = "https://api-netqwix.com";

function configuredApiBase(): string {
  const raw =
    stripEnvUrl(process.env.EXPO_PUBLIC_API_BASE_URL) || DEFAULT_API_BASE;
  return raw.replace(/\/+$/, "");
}

function normalizeBase(url: string): string {
  return url.replace(/\/+$/, "");
}

function stripEnvUrl(raw: string | undefined): string {
  if (!raw?.trim()) return "";
  return raw.replace(/^\uFEFF/, "").trim().replace(/^["']|["']$/g, "");
}

function isStagingApi(api: string): boolean {
  return /api-netqwix\.online/i.test(api);
}

function defaultBases(): { cdn: string; bucket: string } {
  if (isStagingApi(configuredApiBase())) {
    return { cdn: STAGING_CDN, bucket: STAGING_BUCKET };
  }
  return { cdn: PROD_CDN, bucket: PROD_BUCKET };
}

const defaults = defaultBases();

/** Cloudflare CDN for clips, thumbnails, chat media GETs (web `NEXT_PUBLIC_S3_BASE_URL`). */
export const MEDIA_CDN_BASE = normalizeBase(
  stripEnvUrl(process.env.EXPO_PUBLIC_S3_BASE_URL) ||
    stripEnvUrl(process.env.EXPO_PUBLIC_MEDIA_CDN_BASE_URL) ||
    defaults.cdn
);

/** Direct S3 bucket for legacy keys / fallbacks (web `NEXT_PUBLIC_S3_BUCKET_URL`). */
export const S3_BUCKET_BASE = normalizeBase(
  stripEnvUrl(process.env.EXPO_PUBLIC_S3_BUCKET_URL) || defaults.bucket
);

export const MEDIA_CDN_BASE_SLASH = `${MEDIA_CDN_BASE}/`;
export const S3_BUCKET_BASE_SLASH = `${S3_BUCKET_BASE}/`;

export function dataCdnUrl(key: string): string {
  const objectKey = String(key ?? "").trim().replace(/^\/+/, "");
  return objectKey ? `${MEDIA_CDN_BASE}/${objectKey}` : "";
}

/** @deprecated Name kept for web parity — uses configured bucket, not hardcoded prod. */
export function s3ProdUrl(key: string): string {
  const objectKey = String(key ?? "").trim().replace(/^\/+/, "");
  return objectKey ? `${S3_BUCKET_BASE}/${objectKey}` : "";
}

export function mediaCdnHostname(): string {
  try {
    return new URL(MEDIA_CDN_BASE).hostname;
  } catch {
    return "data.netqwix.com";
  }
}

/**
 * When staging API stores keys but UI still has prod CDN URLs (or vice versa),
 * rewrite the host to match the configured media env.
 */
export function rewriteMediaUrlToConfiguredEnv(uri: string): string {
  const raw = String(uri ?? "").trim();
  if (!raw.startsWith("http://") && !raw.startsWith("https://")) return raw;

  const onStaging = MEDIA_CDN_BASE.includes("data-staging");
  if (onStaging) {
    return raw
      .replace(/https:\/\/data\.netqwix\.com\//gi, `${MEDIA_CDN_BASE}/`)
      .replace(
        /https:\/\/netqwix-prod\.s3[.-][\w-]+\.amazonaws\.com\//gi,
        `${S3_BUCKET_BASE}/`
      );
  }
  return raw
    .replace(/https:\/\/data-staging\.netqwix\.com\//gi, `${MEDIA_CDN_BASE}/`)
    .replace(
      /https:\/\/netqwix-staging\.s3[.-][\w-]+\.amazonaws\.com\//gi,
      `${S3_BUCKET_BASE}/`
    );
}
