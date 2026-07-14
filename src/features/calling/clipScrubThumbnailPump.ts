/**
 * Mobile stand-in for web `video.currentTime = progress` paint while scrubbing.
 *
 * Exo/AVPlayer often will not paint seek-while-paused. Mid-drag we show stills.
 *
 * Prod constraint: remote `expo-video-thumbnails` ≈6s/frame. We skip remote URI
 * thumbs and rely on player `generateThumbnailsAsync` + a dense prewarm cache.
 * Exact-bucket miss still paints the *nearest* cached still so the frame never
 * freezes after the first ~0.5s of a scrub.
 *
 * Jest-safe: no expo imports at module top level.
 */

import { bumpScrubCounter, logScrub } from "./clipScrubDebug";

export type ScrubThumb = {
  atSec: number;
  native?: unknown;
  uri?: string;
};

type PlayerLike = {
  generateThumbnailsAsync: (
    times: number | number[],
    options?: { maxWidth?: number; maxHeight?: number }
  ) => Promise<Array<object>>;
};

const THUMB_MAX_WIDTH = 320;
/** Hard ceiling — never let one slow native call freeze scrub paint. */
const PLAYER_THUMB_BUDGET_MS = 160;
const URI_THUMB_BUDGET_MS = 160;
/** ~12.5fps request coalesce so we don't stampede. */
const REQUEST_THROTTLE_MS = 80;
/** Quantize cache to 250ms buckets (= filmstrip spacing). */
const CACHE_BUCKET_SEC = 0.25;
/** Batch prewarm wall clock — one native call for the whole strip. */
const PREWARM_BATCH_BUDGET_MS = 4000;

export type ScrubThumbnailPump = {
  request: (sec: number) => void;
  /** Fill cache while idle so mid-scrub paint is O(1). Safe to call repeatedly. */
  prewarm: (durationSec: number) => void;
  clear: () => void;
  dispose: () => void;
};

export type ScrubThumbFallbackFetch = (
  sec: number
) => Promise<{ uri: string } | null>;

function withBudget<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, ms);
    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

export function scrubCacheBucket(sec: number): number {
  return Math.round(Math.max(0, sec) / CACHE_BUCKET_SEC) * CACHE_BUCKET_SEC;
}

/** Prefer exact bucket, else closest cached still. */
export function nearestCachedThumb(
  cache: Map<number, ScrubThumb>,
  sec: number
): ScrubThumb | null {
  if (cache.size === 0) return null;
  const target = Math.max(0, sec);
  const exact = cache.get(scrubCacheBucket(target));
  if (exact) return { ...exact, atSec: target };

  let best: ScrubThumb | null = null;
  let bestDist = Infinity;
  for (const thumb of cache.values()) {
    const d = Math.abs(thumb.atSec - target);
    if (d < bestDist) {
      bestDist = d;
      best = thumb;
    }
  }
  return best ? { ...best, atSec: target } : null;
}

export function filmstripTimes(durationSec: number): number[] {
  const d = Math.max(0, durationSec);
  if (d <= 0) return [0];
  const out: number[] = [];
  for (let t = 0; t <= d + 1e-6; t += CACHE_BUCKET_SEC) {
    out.push(Number(Math.min(d, t).toFixed(3)));
  }
  if (out[out.length - 1]! < d - 0.01) out.push(Number(d.toFixed(3)));
  return out;
}

/**
 * Player first (clip already decoded), then budgeted URI.
 * Must never hang — a hung fetch freezes the whole scrub pump (`inFlight`).
 */
export async function fetchScrubThumb(args: {
  player: PlayerLike;
  fallbackFetch?: ScrubThumbFallbackFetch | null;
  sec: number;
  cache?: Map<number, ScrubThumb>;
}): Promise<ScrubThumb | null> {
  const target = Math.max(0, args.sec);
  const bucket = scrubCacheBucket(target);
  const cached = args.cache?.get(bucket);
  if (cached) {
    return { ...cached, atSec: target };
  }

  const t0 = Date.now();

  try {
    const thumbs = await withBudget(
      args.player.generateThumbnailsAsync(target, { maxWidth: THUMB_MAX_WIDTH }),
      PLAYER_THUMB_BUDGET_MS
    );
    const native = thumbs?.[0];
    if (native) {
      const thumb: ScrubThumb = { native, atSec: target };
      args.cache?.set(bucket, thumb);
      logScrub(
        "thumb",
        "player-ok",
        { sec: Number(target.toFixed(3)), ms: Date.now() - t0 },
        { key: "fetch" }
      );
      return thumb;
    }
  } catch (e) {
    logScrub(
      "thumb",
      "player-error",
      { sec: Number(target.toFixed(3)), error: String(e) },
      { key: "fetch" }
    );
  }

  if (args.fallbackFetch) {
    const result = await withBudget(args.fallbackFetch(target), URI_THUMB_BUDGET_MS);
    if (result?.uri) {
      const thumb: ScrubThumb = { uri: result.uri, atSec: target };
      args.cache?.set(bucket, thumb);
      logScrub(
        "thumb",
        "uri-ok",
        { sec: Number(target.toFixed(3)), ms: Date.now() - t0 },
        { key: "fetch" }
      );
      return thumb;
    }
    logScrub(
      "thumb",
      "uri-miss-or-timeout",
      {
        sec: Number(target.toFixed(3)),
        budgetMs: URI_THUMB_BUDGET_MS,
        ms: Date.now() - t0,
      },
      { key: "fetch" }
    );
  } else {
    bumpScrubCounter("thumbNoFallback");
  }

  // Last resort: nearest still already in the filmstrip.
  if (args.cache) {
    const near = nearestCachedThumb(args.cache, target);
    if (near) return near;
  }

  return null;
}

export function createScrubThumbnailPump(args: {
  player: PlayerLike;
  isActive: () => boolean;
  onThumb: (thumb: ScrubThumb | null) => void;
  fallbackFetch?: ScrubThumbFallbackFetch | null;
}): ScrubThumbnailPump {
  let disposed = false;
  let inFlight = false;
  let wantedSec: number | null = null;
  let throttleTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmBusy = false;
  let prewarmComplete = false;
  let pendingPrewarmDuration: number | null = null;
  const cache = new Map<number, ScrubThumb>();

  const paintNearestOrExact = (sec: number) => {
    if (!args.isActive()) return false;
    const thumb = nearestCachedThumb(cache, sec);
    if (!thumb) return false;
    args.onThumb(thumb);
    return true;
  };

  const run = async () => {
    if (disposed || inFlight) return;
    if (wantedSec == null || !Number.isFinite(wantedSec)) return;
    inFlight = true;
    let target = wantedSec;
    try {
      for (;;) {
        if (disposed || !args.isActive()) break;
        const thumb = await fetchScrubThumb({
          player: args.player,
          fallbackFetch: args.fallbackFetch,
          sec: target,
          cache,
        });
        if (disposed || !args.isActive()) break;
        if (thumb) args.onThumb(thumb);
        if (
          wantedSec == null ||
          !Number.isFinite(wantedSec) ||
          Math.abs(wantedSec - target) < CACHE_BUCKET_SEC / 2
        ) {
          break;
        }
        target = wantedSec;
      }
    } finally {
      inFlight = false;
      if (
        !disposed &&
        args.isActive() &&
        wantedSec != null &&
        Number.isFinite(wantedSec) &&
        Math.abs(wantedSec - target) >= CACHE_BUCKET_SEC / 2
      ) {
        void run();
      } else if (!disposed && !args.isActive() && pendingPrewarmDuration != null) {
        schedulePrewarm(pendingPrewarmDuration);
      }
    }
  };

  const scheduleRun = () => {
    if (disposed) return;
    if (throttleTimer != null) return;
    throttleTimer = setTimeout(() => {
      throttleTimer = null;
      void run();
    }, REQUEST_THROTTLE_MS);
  };

  const runPrewarm = async (durationSec: number) => {
    if (disposed || prewarmBusy || prewarmComplete) return;
    // Wait out an active scrub — don't abort and leave a 2-frame strip forever.
    if (args.isActive() || inFlight) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    prewarmBusy = true;
    pendingPrewarmDuration = null;
    const times = filmstripTimes(durationSec);
    logScrub(
      "thumb",
      "prewarm-start",
      { durationSec: Number(durationSec.toFixed(2)), steps: times.length },
      { force: true }
    );
    try {
      // One batched native call fills the whole filmstrip (when supported).
      const batch = await withBudget(
        args.player.generateThumbnailsAsync(times, { maxWidth: THUMB_MAX_WIDTH }),
        PREWARM_BATCH_BUDGET_MS
      );
      if (batch && batch.length > 0) {
        for (let i = 0; i < Math.min(batch.length, times.length); i++) {
          const native = batch[i];
          const sec = times[i]!;
          if (native) cache.set(scrubCacheBucket(sec), { native, atSec: sec });
        }
      } else {
        // Sequential fallback if batch returns empty / times out.
        for (const sec of times) {
          if (disposed) return;
          if (args.isActive()) {
            pendingPrewarmDuration = durationSec;
            return;
          }
          const bucket = scrubCacheBucket(sec);
          if (cache.has(bucket)) continue;
          const thumbs = await withBudget(
            args.player.generateThumbnailsAsync(sec, {
              maxWidth: THUMB_MAX_WIDTH,
            }),
            600
          );
          const native = thumbs?.[0];
          if (native) cache.set(bucket, { native, atSec: sec });
        }
      }
      // "Complete" once we have enough coverage to scrub without freezing.
      const needed = Math.max(3, Math.ceil(times.length * 0.5));
      prewarmComplete = cache.size >= needed;
      logScrub(
        "thumb",
        "prewarm-done",
        { cached: cache.size, needed, complete: prewarmComplete },
        { force: true }
      );
      if (!prewarmComplete && !disposed) {
        pendingPrewarmDuration = durationSec;
      }
    } finally {
      prewarmBusy = false;
      if (
        !disposed &&
        !prewarmComplete &&
        pendingPrewarmDuration != null &&
        !args.isActive()
      ) {
        schedulePrewarm(pendingPrewarmDuration);
      }
    }
  };

  const schedulePrewarm = (durationSec: number) => {
    if (disposed || prewarmComplete) return;
    pendingPrewarmDuration = durationSec;
    if (prewarmTimer != null) clearTimeout(prewarmTimer);
    prewarmTimer = setTimeout(() => {
      prewarmTimer = null;
      void runPrewarm(durationSec);
    }, 80);
  };

  return {
    request(sec: number) {
      if (disposed || !Number.isFinite(sec)) return;
      wantedSec = Math.max(0, sec);
      bumpScrubCounter("thumbRequest");
      const exact = cache.has(scrubCacheBucket(wantedSec));
      logScrub(
        "thumb",
        "pump-request",
        {
          sec: Number(wantedSec.toFixed(3)),
          inFlight,
          cached: exact,
          strip: cache.size,
        },
        { key: "request" }
      );
      // Always paint something if the filmstrip has any frame.
      if (paintNearestOrExact(wantedSec)) {
        if (exact) return;
        // Exact miss — still try a budgeted refresh in background.
      }
      if (inFlight) return;
      scheduleRun();
    },
    prewarm(durationSec: number) {
      if (disposed || !Number.isFinite(durationSec) || durationSec <= 0) return;
      if (prewarmComplete) return;
      schedulePrewarm(durationSec);
    },
    clear() {
      wantedSec = null;
      if (throttleTimer != null) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
      }
      args.onThumb(null);
      // Resume filmstrip fill that scrub interrupted.
      if (!prewarmComplete && pendingPrewarmDuration != null) {
        schedulePrewarm(pendingPrewarmDuration);
      }
    },
    dispose() {
      disposed = true;
      wantedSec = null;
      pendingPrewarmDuration = null;
      if (throttleTimer != null) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
      }
      if (prewarmTimer != null) {
        clearTimeout(prewarmTimer);
        prewarmTimer = null;
      }
      cache.clear();
      args.onThumb(null);
    },
  };
}

export function scrubThumbImageSource(
  thumb: ScrubThumb | null | undefined
): unknown | { uri: string } | null {
  if (!thumb) return null;
  if (thumb.uri) return { uri: thumb.uri };
  if (thumb.native != null) return thumb.native;
  return null;
}

/**
 * Local / file URIs only for mid-scrub. Remote https:// thumbs take multi-seconds
 * per frame on Android and freeze the paint pump.
 */
export function createUriScrubThumbFallback(
  mediaUri: string | null | undefined
): ScrubThumbFallbackFetch | null {
  const uri = String(mediaUri ?? "").trim();
  if (!uri || uri.startsWith("content://")) {
    logScrub(
      "thumb",
      "fallback-disabled",
      {
        reason: !uri ? "empty-uri" : "content-scheme",
        uriPrefix: uri.slice(0, 48),
      },
      { force: true }
    );
    return null;
  }
  if (/^https?:\/\//i.test(uri)) {
    logScrub(
      "thumb",
      "fallback-skip-remote",
      { uriPrefix: uri.slice(0, 64) },
      { force: true }
    );
    // ponytail: remote getThumbnailAsync ≈6s/frame and blocks scrub; player thumbs only.
    // Upgrade: local clip cache / server filmstrip.
    return null;
  }
  return async (sec: number) => {
    const VideoThumbnails = await import("expo-video-thumbnails");
    const result = await VideoThumbnails.getThumbnailAsync(uri, {
      time: Math.floor(Math.max(0, sec) * 1000),
      quality: 0.35,
    });
    return result?.uri ? { uri: result.uri } : null;
  };
}
