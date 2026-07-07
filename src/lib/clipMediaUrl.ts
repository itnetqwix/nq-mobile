// ponytail: commonService.ts and reportService.ts both point endpoint at CLOUDFLARE_R2, not S3
/** R2 public bucket — all uploads (clips, thumbnails, screenshots) go here. */
export const ASSET_R2_BASE = "https://pub-fffe76fa8765416caa3d396262faa16a.r2.dev/";

/** @deprecated Use ASSET_R2_BASE. */
const CLIP_R2_BASE = ASSET_R2_BASE;

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("http://") || value.startsWith("https://"))
  );
}

function prodS3UrlFromFileKey(fileKey: string): string {
  const trimmed = fileKey.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const key = trimmed.startsWith("/") ? trimmed.slice(1) : trimmed;
  return `${ASSET_R2_BASE}${key}`;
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
    return prodS3UrlFromFileKey(String(fileKey));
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
 * Thumbnail URL — mirrors web `Utils.generateThumbnailURL` (always S3 prod bucket
 * for stored keys, not `data.netqwix.com`).
 */
export function getClipThumbnailUrl(clip: any): string {
  if (!clip) return "";

  const raw =
    clip.thumbnail ??
    clip.thumbnail_url ??
    clip.thumbnailUrl ??
    clip.poster ??
    clip.poster_url;
  if (raw == null || String(raw).trim() === "") return "";
  const thumb = String(raw).trim();
  if (isHttpUrl(thumb)) return thumb;
  return prodS3UrlFromFileKey(thumb);
}

export function isLikelyPdf(pathOrName?: string | null): boolean {
  if (!pathOrName) return false;
  return /\.pdf(\?|$)/i.test(String(pathOrName));
}

export function isLikelyAudio(pathOrName?: string | null): boolean {
  if (!pathOrName) return false;
  return /\.(m4a|mp3|aac|wav|ogg|caf)(\?|$)/i.test(String(pathOrName));
}
