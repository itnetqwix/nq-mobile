import * as FileSystem from "expo-file-system/legacy";
import {
  getProfileImageUrl,
  getProfileImageUrlFallback,
} from "../../lib/imageUtils";
import { colorsLight } from "../../theme/colors";
import {
  GAME_PLAN_FRAME_TITLE_MAX,
  GAME_PLAN_NOTES_MAX,
  clampGamePlanField,
} from "./gamePlanLimits";

/** Backend report item shape from `/report/add-image` and `/report/create`. */
export type ReportScreenshotItem = {
  title?: string;
  description?: string;
  imageUrl: string;
};

/**
 * Mid-lesson screenshot saves used to stamp "Session notes" into report
 * title/topic — treat that sentinel as empty so plan fields stay placeholders.
 */
/** Auto-filled defaults from older saves — the plan form must show placeholders instead. */
const GAME_PLAN_PLACEHOLDER_VALUES = /^(session notes|lesson game plan|session game plan)$/i;

export function sanitizeGamePlanField(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (GAME_PLAN_PLACEHOLDER_VALUES.test(s)) return "";
  return s;
}

export function reportImageBasename(key: string): string {
  const s = String(key || "")
    .trim()
    .replace(/^\/+/, "");
  if (!s) return "";
  const parts = s.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

export function sameReportImageKey(a: string, b: string): boolean {
  const left = String(a || "").trim();
  const right = String(b || "").trim();
  if (!left || !right) return false;
  if (left === right) return true;
  const bareA = reportImageBasename(left);
  const bareB = reportImageBasename(right);
  return !!bareA && bareA === bareB;
}

export function preferReportImageKey(a: string, b: string): string {
  const left = String(a || "").trim();
  const right = String(b || "").trim();
  if (!left) return right;
  if (!right) return left;
  const leftNs = left.includes("/");
  const rightNs = right.includes("/");
  if (leftNs !== rightNs) return leftNs ? left : right;
  return left.length >= right.length ? left : right;
}

/** Find frame by exact or basename-equal image key. */
export function findReportItemIndex(
  items: Array<{ imageUrl: string }>,
  key: string
): number {
  const exact = items.findIndex((i) => i.imageUrl === key);
  if (exact >= 0) return exact;
  return items.findIndex((i) => sameReportImageKey(i.imageUrl, key));
}

/**
 * Upsert title/description onto the matching frame; keep the namespaced key.
 */
export function upsertReportScreenshotCaptions(
  items: ReportScreenshotItem[],
  key: string,
  title: string,
  description: string
): ReportScreenshotItem[] {
  const reportData = [...items];
  const idx = findReportItemIndex(reportData, key);
  const nextTitle = title.trim();
  const nextDesc = description.trim();
  if (idx >= 0) {
    const prev = reportData[idx];
    reportData[idx] = {
      ...prev,
      imageUrl: preferReportImageKey(prev.imageUrl, key),
      title: nextTitle,
      description: nextDesc,
    };
    return reportData;
  }
  reportData.push({
    imageUrl: key,
    title: nextTitle,
    description: nextDesc,
  });
  return reportData;
}

function imageKeyFromEntry(x: unknown): string {
  if (typeof x === "string" && x.trim()) return x.trim();
  if (!x || typeof x !== "object") return "";
  const o = x as Record<string, unknown>;
  const url =
    (typeof o.imageUrl === "string" && o.imageUrl) ||
    (typeof o.name === "string" && o.name) ||
    (typeof o.key === "string" && o.key) ||
    "";
  return url.trim();
}

/** Normalize mixed legacy reportData into S3 image keys. */
export function normalizeReportImageKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(imageKeyFromEntry).filter(Boolean);
}

/** Parse reportData into structured items (preserves descriptions). */
export function parseReportScreenshotItems(raw: unknown): ReportScreenshotItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ReportScreenshotItem[] = [];
  for (const x of raw) {
    const imageUrl = imageKeyFromEntry(x);
    if (!imageUrl) continue;
    if (typeof x === "object" && x !== null) {
      const o = x as Record<string, unknown>;
      const title = typeof o.title === "string" ? o.title : "";
      const description =
        typeof o.description === "string"
          ? o.description
          : typeof o.desc === "string"
            ? o.desc
            : "";
      const idx = findReportItemIndex(out, imageUrl);
      if (idx >= 0) {
        const prev = out[idx];
        out[idx] = {
          imageUrl: preferReportImageKey(prev.imageUrl, imageUrl),
          title: title.trim() || prev.title || "",
          description: description.trim() || prev.description || "",
        };
      } else {
        out.push({ imageUrl, title, description });
      }
    } else {
      if (findReportItemIndex(out, imageUrl) < 0) {
        out.push({ imageUrl, title: "", description: "" });
      }
    }
  }
  return out;
}

/** Append keys missing from `base` (by basename); keeps base captions + order. */
export function mergeReportScreenshotItems(
  base: ReportScreenshotItem[],
  extraKeys: string[]
): ReportScreenshotItem[] {
  const out = [...base];
  for (const key of extraKeys) {
    const k = String(key || "").trim();
    if (!k) continue;
    const idx = findReportItemIndex(out, k);
    if (idx >= 0) {
      out[idx] = { ...out[idx], imageUrl: preferReportImageKey(out[idx].imageUrl, k) };
    } else {
      out.push({ imageUrl: k, title: "", description: "" });
    }
  }
  return out;
}

/** Build reportData payload for `/report/create` from items or keys. */
export function toReportDataPayload(
  items: ReportScreenshotItem[]
): ReportScreenshotItem[] {
  return items
    .filter((i) => i.imageUrl)
    .map((i) => ({
      imageUrl: i.imageUrl,
      title: clampGamePlanField(i.title, GAME_PLAN_FRAME_TITLE_MAX, { singleLine: true }),
      description: clampGamePlanField(i.description, GAME_PLAN_NOTES_MAX),
    }));
}

/** Inline placeholder when an S3 frame fails to load for PDF embedding. */
export const PDF_FRAME_IMAGE_MISSING_PLACEHOLDER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="100%" height="100%" fill="${colorsLight.surface}"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="14" fill="${colorsLight.textMuted}">Image unavailable</text></svg>`
)}`;

async function remoteImageToDataUrl(url: string, attempt = 0): Promise<string | null> {
  try {
    const dest = `${FileSystem.cacheDirectory}gp-${Date.now()}-${Math.random().toString(36).slice(2)}.img`;
    const dl = await FileSystem.downloadAsync(url, dest);
    if (dl.status < 200 || dl.status >= 300) {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        return remoteImageToDataUrl(url, attempt + 1);
      }
      return null;
    }
    const mime = String((dl as { mimeType?: string }).mimeType ?? "").toLowerCase();
    // CDN 404 pages are often text/html — never embed those as PDF frames.
    if (mime.includes("html") || mime.includes("text/")) {
      await FileSystem.deleteAsync(dl.uri, { idempotent: true }).catch(() => {});
      return null;
    }
    // Downscale before base64 embed — large data-URLs OOM expo-print WebViews.
    let readUri = dl.uri;
    try {
      const { manipulateAsync, SaveFormat } = await import("expo-image-manipulator");
      const resized = await manipulateAsync(
        dl.uri,
        [{ resize: { width: 960 } }],
        { compress: 0.82, format: SaveFormat.JPEG }
      );
      readUri = resized.uri;
    } catch {
      /* keep original if manipulator unavailable */
    }
    const b64 = await FileSystem.readAsStringAsync(readUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    await FileSystem.deleteAsync(dl.uri, { idempotent: true }).catch(() => {});
    if (readUri !== dl.uri) {
      await FileSystem.deleteAsync(readUri, { idempotent: true }).catch(() => {});
    }
    return `data:image/jpeg;base64,${b64}`;
  } catch {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      return remoteImageToDataUrl(url, attempt + 1);
    }
    return null;
  }
}

/** Same host rules as in-app Image — Cloudflare data CDN for bare report keys. */
export function reportScreenshotUrl(key: string): string {
  if (!key?.trim()) return "";
  return getProfileImageUrl(key);
}

/** CDN URL with direct-bucket fallback for in-call screenshot previews. */
export function reportScreenshotPreviewUrls(key: string): {
  primary: string;
  fallback?: string;
} {
  const primary = reportScreenshotUrl(key);
  const alt = getProfileImageUrlFallback(key);
  return {
    primary,
    fallback: alt && alt !== primary ? alt : undefined,
  };
}

async function resolveOneKeyToDataUrl(key: string): Promise<string | null> {
  const primary = reportScreenshotUrl(key);
  if (!primary) return null;
  const first = await remoteImageToDataUrl(primary);
  if (first) return first;
  const alt = getProfileImageUrlFallback(key);
  if (!alt || alt === primary) return null;
  return remoteImageToDataUrl(alt);
}

const PDF_IMAGE_CONCURRENCY = 3;
// ponytail: FIFO cap, not LRU — preview then publish reuse the same few frames.
const PDF_IMAGE_CACHE_MAX = 40;
const pdfImageCache = new Map<string, string>();

/** Drop a cached frame after its object was overwritten (e.g. crop re-upload to the same key). */
export function forgetPdfImageCache(key: string): void {
  pdfImageCache.delete(key);
}

/** Fetch screenshots as base64; returns one entry per key (`null` when load fails after retries). */
export async function resolveBase64DataUrlsForPdf(
  keys: string[]
): Promise<Array<string | null>> {
  // Unbounded Promise.all downloaded + resized every frame at once and spiked memory.
  const out: Array<string | null> = new Array(keys.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const i = next++;
      const key = keys[i];
      const cached = pdfImageCache.get(key);
      if (cached) {
        out[i] = cached;
        continue;
      }
      const url = await resolveOneKeyToDataUrl(key);
      if (url) {
        pdfImageCache.set(key, url);
        if (pdfImageCache.size > PDF_IMAGE_CACHE_MAX) {
          pdfImageCache.delete(pdfImageCache.keys().next().value as string);
        }
      }
      out[i] = url;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(PDF_IMAGE_CONCURRENCY, keys.length) }, worker)
  );
  return out;
}

/** Fetch S3 images and return base64 data URLs for PDF HTML embedding. */
export async function fetchImageKeysAsBase64DataUrls(
  keys: string[]
): Promise<string[]> {
  const results = await resolveBase64DataUrlsForPdf(keys);
  return results.filter((x): x is string => !!x);
}

/**
 * Web parity: PDF HTML must use inline base64 only (expo-print won't load remote URLs).
 * @throws if every image fails to convert
 */
export async function requireBase64DataUrlsForPdf(keys: string[]): Promise<string[]> {
  const dataUrls = await resolveBase64DataUrlsForPdf(keys);
  if (keys.length === 0) return [];
  const loaded = dataUrls.filter((x): x is string => !!x);
  if (loaded.length === 0) {
    throw new Error(
      "Could not load screenshots for the PDF. Check your connection and try again."
    );
  }
  if (loaded.length !== keys.length) {
    const missing = keys.length - loaded.length;
    throw new Error(
      `Could not load ${missing} screenshot${missing === 1 ? "" : "s"} for the PDF. Check your connection and try again.`
    );
  }
  return loaded;
}
