/**
 * Remote https:// clips make MediaMetadataRetriever / getThumbnailAsync
 * too slow for mid-scrub filmstrips. Cache once to a local file so thumbs
 * are generated from disk (practice + live share ClipPlayer).
 */

import * as FileSystem from "expo-file-system/legacy";
import { logScrub } from "./clipScrubDebug";

const inflight = new Map<string, Promise<string | null>>();
const ready = new Map<string, string>();

function extensionFromUrl(url: string): string {
  const path = url.split("?")[0] ?? "";
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext && ["mp4", "mov", "mpeg", "webm", "m4v"].includes(ext)) return ext;
  return "mp4";
}

function cacheKey(uri: string): string {
  const base = uri.split("?")[0] ?? uri;
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) {
    h ^= base.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `nq_scrub_${(h >>> 0).toString(36)}`;
}

/** Sync hit — null until download finishes. */
export function getCachedScrubClipUri(uri: string): string | null {
  const u = String(uri ?? "").trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) return u;
  return ready.get(cacheKey(u)) ?? null;
}

/**
 * Ensure a remote clip is on disk for scrub thumbnails.
 * Idempotent; concurrent callers share one download.
 */
export function ensureScrubClipCached(uri: string): Promise<string | null> {
  const u = String(uri ?? "").trim();
  if (!u) return Promise.resolve(null);
  if (!/^https?:\/\//i.test(u)) return Promise.resolve(u);

  const key = cacheKey(u);
  const hit = ready.get(key);
  if (hit) return Promise.resolve(hit);

  const existing = inflight.get(key);
  if (existing) return existing;

  const job = (async () => {
    try {
      const dir = FileSystem.cacheDirectory;
      if (!dir) return null;
      const dest = `${dir}${key}.${extensionFromUrl(u)}`;
      const info = await FileSystem.getInfoAsync(dest);
      if (info.exists && (info.size ?? 0) > 0) {
        ready.set(key, dest);
        logScrub("thumb", "local-cache-hit", { key }, { force: true });
        return dest;
      }
      logScrub("thumb", "local-cache-download", { key }, { force: true });
      const result = await FileSystem.downloadAsync(u, dest);
      if (!result?.uri) return null;
      ready.set(key, result.uri);
      logScrub(
        "thumb",
        "local-cache-ready",
        { key, bytes: result.headers?.["Content-Length"] ?? null },
        { force: true }
      );
      return result.uri;
    } catch (e) {
      logScrub(
        "thumb",
        "local-cache-fail",
        { error: String(e) },
        { force: true }
      );
      return null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, job);
  return job;
}

/** Test / dispose helpers — not used in production paths. */
export function __resetScrubClipCacheForTests() {
  inflight.clear();
  ready.clear();
}
