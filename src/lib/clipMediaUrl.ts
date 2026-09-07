import { dataCdnUrl, s3ProdUrl } from "./imageUtils";
import {
  MEDIA_CDN_BASE_SLASH,
  rewriteMediaUrlToConfiguredEnv,
  S3_BUCKET_BASE_SLASH,
} from "../config/mediaBases";
import { phase1ClipPlaybackUrl } from "./sessions/sessionContract";

/** Public CDN — used for legacy clip assets on the data host. */
export const ASSET_R2_BASE = MEDIA_CDN_BASE_SLASH;

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("http://") || value.startsWith("https://"))
  );
}

function normalizeObjectKey(fileKey: string): string {
  const trimmed = fileKey.trim();
  return trimmed.startsWith("/") ? trimmed.slice(1) : trimmed;
}

function playbackUrlFromFileKey(fileKey: string): string {
  const trimmed = fileKey.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const objectKey = normalizeObjectKey(trimmed);
  // Locker clips are public on the data CDN (web `getSignedURL` / admin parity).
  if (objectKey.startsWith("clips/")) {
    return dataCdnUrl(objectKey);
  }
  return s3ProdUrl(objectKey);
}

function pickClipFileKey(clip: any): string {
  if (!clip) return "";
  const raw =
    clip.file_name ??
    clip.filename ??
    clip.file_id ??
    clip.r2_key ??
    clip.r2Key ??
    clip.storage_key ??
    clip.object_key;
  if (raw == null || String(raw).trim() === "") return "";
  return String(raw).trim();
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
  if (isHttpUrl(key)) return rewriteMediaUrlToConfiguredEnv(key);
  const cdnHost = ASSET_R2_BASE.replace(/^https:\/\//, "").replace(/\/+$/, "");
  if (key.startsWith(`${cdnHost}/`) || key.startsWith("data.netqwix.com/") || key.startsWith("data-staging.netqwix.com/")) {
    return rewriteMediaUrlToConfiguredEnv(
      key.startsWith("http") ? key : `https://${key.replace(/^\/+/, "")}`
    );
  }
  const objectKey = key.startsWith("/") ? key.slice(1) : key;
  if (objectKey.startsWith("thumbnails/") || objectKey.startsWith("clips/")) {
    return dataCdnUrl(objectKey);
  }
  return s3ProdUrl(objectKey);
}

/**
 * Best-effort playback URL for a clip document returned by `/common/get-clips`
 * or `ON_VIDEO_SELECT` (prefer `playbackUrl` / `video_url` from the emitter).
 * Phase 1: progressive only — adaptive (m3u8/mpd) rejected while HLS deferred.
 */
export function getClipPlaybackUrl(clip: any): string {
  if (!clip) return "";

  const candidates = [
    clip.playbackUrl,
    clip.video_url,
    clip.videoUrl,
    clip.file_url,
    clip.fileUrl,
    clip.url,
    clip.stream_url,
  ];
  for (const direct of candidates) {
    if (!isHttpUrl(direct)) continue;
    const gated = phase1ClipPlaybackUrl(rewriteMediaUrlToConfiguredEnv(direct));
    if (gated) return gated;
  }

  const fileKey = pickClipFileKey(clip);
  if (fileKey) {
    return phase1ClipPlaybackUrl(playbackUrlFromFileKey(fileKey)) ?? "";
  }

  return "";
}

/** Alternate CDN host when the S3 prod playback URL fails to load. */
export function getClipPlaybackUrlFallback(clip: any): string {
  const fileKey = pickClipFileKey(clip);
  if (!fileKey || isHttpUrl(fileKey)) return "";
  const primary = playbackUrlFromFileKey(fileKey);
  const alt = dataCdnUrl(normalizeObjectKey(fileKey));
  if (alt === primary) return "";
  return phase1ClipPlaybackUrl(alt) ?? "";
}

/** Swap S3 prod ↔ data CDN when only a resolved URL is available (e.g. viewer playlist). */
export function getAlternatePlaybackUrl(uri: string): string {
  if (!uri) return "";
  const rewritten = rewriteMediaUrlToConfiguredEnv(uri);
  if (rewritten.startsWith(S3_BUCKET_BASE_SLASH)) {
    const alt = dataCdnUrl(rewritten.slice(S3_BUCKET_BASE_SLASH.length));
    return alt !== rewritten ? alt : "";
  }
  if (rewritten.startsWith(MEDIA_CDN_BASE_SLASH)) {
    const alt = s3ProdUrl(rewritten.slice(MEDIA_CDN_BASE_SLASH.length));
    return alt !== rewritten ? alt : "";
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
  if (!key || isHttpUrl(key)) return "";
  const cdnHost = ASSET_R2_BASE.replace(/^https:\/\//, "").replace(/\/+$/, "");
  if (key.startsWith(`${cdnHost}/`) || key.startsWith("data.netqwix.com/") || key.startsWith("data-staging.netqwix.com/")) {
    return "";
  }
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
