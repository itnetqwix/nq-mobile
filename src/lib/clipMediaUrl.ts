import { dataCdnUrl, s3ProdUrl } from "./imageUtils";

/** Public CDN — used for clip playback keys and legacy assets. */
export const ASSET_R2_BASE = "https://data.netqwix.com/";

/** @deprecated Use ASSET_R2_BASE. */
const CLIP_R2_BASE = ASSET_R2_BASE;

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("http://") || value.startsWith("https://"))
  );
}

function assetCdnUrlFromFileKey(fileKey: string): string {
  const trimmed = fileKey.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const key = trimmed.startsWith("/") ? trimmed.slice(1) : trimmed;
  return `${ASSET_R2_BASE}${key}`;
}

function pickClipThumbnailKey(clip: any): string {
  if (!clip) return "";
  const raw =
    clip.thumbnail ??
    clip.thumbnail_url ??
    clip.thumbnailUrl ??
    clip.poster ??
    clip.poster_url;
  if (raw == null || String(raw).trim() === "") return "";
  return String(raw).trim();
}

function resolveClipThumbnailUrlFromKey(key: string): string {
  if (!key) return "";
  if (isHttpUrl(key)) return key;
  if (key.startsWith("data.netqwix.com/")) {
    return `https://${key}`;
  }
  const objectKey = key.startsWith("/") ? key.slice(1) : key;
  // Thumbnails are uploaded to S3 prod (`clipPresignService`); web uses the same host.
  return s3ProdUrl(objectKey);
}

/**
 * Best-effort playback URL for a clip document returned by `/common/get-clips`
 * or `ON_VIDEO_SELECT` (prefer `playbackUrl` / `video_url` from the emitter).
 */
export function getClipPlaybackUrl(clip: any): string {
  if (!clip) return "";

  const direct =
    clip.playbackUrl ??
    clip.video_url ??
    clip.videoUrl ??
    clip.file_url ??
    clip.fileUrl ??
    clip.url ??
    clip.stream_url;
  if (isHttpUrl(direct)) return direct;

  const fileKey = clip.file_name ?? clip.filename ?? clip.file_id;
  if (fileKey != null && String(fileKey).trim() !== "") {
    return assetCdnUrlFromFileKey(String(fileKey));
  }

  const r2Key =
    clip.r2_key ?? clip.r2Key ?? clip.storage_key ?? clip.object_key ?? null;
  if (r2Key && String(r2Key).trim()) {
    const key = String(r2Key).replace(/^\//, "");
    return `${CLIP_R2_BASE}${key}`;
  }

  return "";
}

/**
 * Thumbnail URL — mirrors web `Utils.generateThumbnailURL` (S3 prod bucket for
 * stored keys). Use {@link getClipThumbnailUrlFallback} when the primary host 404s.
 */
export function getClipThumbnailUrl(clip: any): string {
  return resolveClipThumbnailUrlFromKey(pickClipThumbnailKey(clip));
}

/** Alternate CDN host when the S3 prod URL fails to load. */
export function getClipThumbnailUrlFallback(clip: any): string {
  const key = pickClipThumbnailKey(clip);
  if (!key || isHttpUrl(key) || key.startsWith("data.netqwix.com/")) return "";
  const objectKey = key.startsWith("/") ? key.slice(1) : key;
  const primary = resolveClipThumbnailUrlFromKey(key);
  const alt = dataCdnUrl(objectKey);
  return alt !== primary ? alt : "";
}

export function isLikelyPdf(pathOrName?: string | null): boolean {
  if (!pathOrName) return false;
  return /\.pdf(\?|$)/i.test(String(pathOrName));
}

export function isLikelyAudio(pathOrName?: string | null): boolean {
  if (!pathOrName) return false;
  return /\.(m4a|mp3|aac|wav|ogg|caf)(\?|$)/i.test(String(pathOrName));
}
