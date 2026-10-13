/**
 * Local copy of every screenshot the trainer takes, keyed by its uploaded object key.
 *
 * The Game Plan page used to rebuild each thumbnail from the CDN URL alone. Right after a
 * capture the CDN can still 404 (S3 → R2 backfill, propagation), or the crop re-upload keeps
 * the same key, and the tile just stayed black. The photo the trainer actually took is already
 * on the device — show that first and let the CDN copy be the fallback.
 */

import * as FileSystem from "expo-file-system/legacy";

import { mmkvHotStorage } from "../../lib/storage/mmkvHotStorage";

const STORAGE_KEY = "nq_screenshot_local_v1";
const DIR = "gp-shots/";
/** Enough for several lessons' worth of frames without growing unbounded. */
const MAX_ENTRIES = 60;

type Entry = { key: string; uri: string; at: number };

function read(): Entry[] {
  try {
    const raw = mmkvHotStorage.getString(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Entry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: Entry[]) {
  try {
    mmkvHotStorage.set(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* best effort */
  }
}

/** Keys may be bare filenames or namespaced paths — match on the basename like the server does. */
export function screenshotCacheId(key: string): string {
  const parts = String(key ?? "")
    .trim()
    .replace(/^\/+/, "")
    .split("/")
    .filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

/** Local file for this screenshot key, if we kept one. Sync so render can use it directly. */
export function getLocalScreenshotUri(key: string | null | undefined): string | null {
  const id = screenshotCacheId(key ?? "");
  if (!id) return null;
  return read().find((e) => screenshotCacheId(e.key) === id)?.uri ?? null;
}

/**
 * Copy `sourceUri` somewhere durable and remember it for `key`. The upload queue deletes its
 * source file after a successful PUT, so we always copy rather than point at it.
 */
export async function rememberLocalScreenshot(
  key: string | null | undefined,
  sourceUri: string | null | undefined
): Promise<void> {
  const id = screenshotCacheId(key ?? "");
  const from = String(sourceUri ?? "").split("?")[0];
  if (!id || !from) return;
  try {
    const base = FileSystem.cacheDirectory;
    if (!base) return;
    await FileSystem.makeDirectoryAsync(`${base}${DIR}`, { intermediates: true }).catch(
      () => undefined
    );
    // Unique per write: a crop overwrites the same key and expo-image caches by URI.
    const dest = `${base}${DIR}${id.replace(/[^A-Za-z0-9._-]/g, "_")}-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from, to: dest });

    const prev = read();
    const stale = prev.filter((e) => screenshotCacheId(e.key) === id);
    const kept = prev.filter((e) => screenshotCacheId(e.key) !== id);
    kept.push({ key: String(key), uri: dest, at: Date.now() });
    const overflow = kept.length > MAX_ENTRIES ? kept.splice(0, kept.length - MAX_ENTRIES) : [];
    write(kept);
    for (const e of [...stale, ...overflow]) {
      void FileSystem.deleteAsync(e.uri, { idempotent: true }).catch(() => undefined);
    }
  } catch {
    /* the CDN copy still works; this only makes the preview faster and more reliable */
  }
}

/** Drop the local copy (e.g. screenshot removed from the plan). */
export function forgetLocalScreenshot(key: string | null | undefined): void {
  const id = screenshotCacheId(key ?? "");
  if (!id) return;
  const prev = read();
  const hit = prev.filter((e) => screenshotCacheId(e.key) === id);
  if (!hit.length) return;
  write(prev.filter((e) => screenshotCacheId(e.key) !== id));
  for (const e of hit) {
    void FileSystem.deleteAsync(e.uri, { idempotent: true }).catch(() => undefined);
  }
}
