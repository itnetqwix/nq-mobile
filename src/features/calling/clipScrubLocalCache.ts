/**
 * Disk cache for remote lesson clips (progressive MP4).
 * Used for scrub filmstrips AND warm playback when lobby/join prewarm finishes
 * before ClipPlayer mounts (trainee VIDEO_READY speed).
 *
 * Concurrent downloads capped so dual-clip + WebRTC do not thrash the link.
 */

import * as FileSystem from "expo-file-system/legacy";
import { logScrub } from "./clipScrubDebug";

const inflight = new Map<string, Promise<string | null>>();
const ready = new Map<string, string>();

/** Max parallel CDN downloads (lobby + call). Queue the rest. Two so a dual-clip pair warms together. */
const MAX_CONCURRENT_DOWNLOADS = 2;
let activeDownloads = 0;
const waitQueue: Array<() => void> = [];

function acquireDownloadSlot(): Promise<void> {
  if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) {
    activeDownloads += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeDownloads += 1;
      resolve();
    });
  });
}

function releaseDownloadSlot(): void {
  activeDownloads = Math.max(0, activeDownloads - 1);
  const next = waitQueue.shift();
  if (next) next();
}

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
export function getCachedClipUri(uri: string): string | null {
  const u = String(uri ?? "").trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) return u;
  return ready.get(cacheKey(u)) ?? null;
}

/** @deprecated Prefer getCachedClipUri — same map. */
export const getCachedScrubClipUri = getCachedClipUri;

/**
 * Ensure a remote clip is on disk (playback + scrub thumbs).
 * Idempotent; concurrent callers share one download.
 */
export function ensureClipCached(uri: string): Promise<string | null> {
  const u = String(uri ?? "").trim();
  if (!u) return Promise.resolve(null);
  if (!/^https?:\/\//i.test(u)) return Promise.resolve(u);

  const key = cacheKey(u);
  const hit = ready.get(key);
  if (hit) return Promise.resolve(hit);

  const existing = inflight.get(key);
  if (existing) return existing;

  const job = (async () => {
    await acquireDownloadSlot();
    try {
      const again = ready.get(key);
      if (again) return again;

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
      releaseDownloadSlot();
    }
  })();

  inflight.set(key, job);
  return job;
}

/** @deprecated Prefer ensureClipCached — same download path. */
export const ensureScrubClipCached = ensureClipCached;

/** Non-blocking lobby/join prewarm — up to `limit` booking clip URLs. */
export function prewarmBookingClipUrls(
  urls: Array<string | null | undefined>,
  limit = 2
): void {
  const seen = new Set<string>();
  for (const raw of urls) {
    if (seen.size >= limit) break;
    const u = String(raw ?? "").trim();
    if (!u || !/^https?:\/\//i.test(u)) continue;
    const key = cacheKey(u);
    if (seen.has(key)) continue;
    seen.add(key);
    void ensureClipCached(u);
  }
}

/** Test / dispose helpers — not used in production paths. */
export function __resetScrubClipCacheForTests() {
  inflight.clear();
  ready.clear();
  activeDownloads = 0;
  waitQueue.length = 0;
}

/** @deprecated alias */
export const __resetClipCacheForTests = __resetScrubClipCacheForTests;
