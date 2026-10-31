/**
 * Mobile stand-in for web `video.currentTime = progress` paint while scrubbing.
 *
 * Exo/AVPlayer often will not paint seek-while-paused. Mid-drag we show stills.
 *
 * Strategy:
 * 1. Seed a few keyframes ASAP (survives immediate drag).
 * 2. Densify the filmstrip in the background (OK to continue while scrubbing).
 * 3. Mid-drag always paint nearest cached still — never leave a blank pane.
 *
 * Jest-safe: no expo imports at module top level.
 */

import { bumpScrubCounter, logScrub } from "./clipScrubDebug";
import {
  ensureScrubClipCached,
  getCachedScrubClipUri,
} from "./clipScrubLocalCache";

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

/** 180 px (was 240): ~45% less decoded image memory per still — scrub stills are small on screen. */
const THUMB_MAX_WIDTH = 180;
/** Player thumb budget (rarely used — HTTPS player batch is empty on device). */
const PLAYER_THUMB_BUDGET_MS = 250;
const URI_THUMB_BUDGET_MS = 400;
/**
 * Local-file stills for ~20fps scrub. Idle only, full await.
 * Parallel workers cut seed from ~5s → ~1.5s (MMR is mostly serial but overlap helps).
 */
/** One decode at a time (was 3): with two clips that was 6 simultaneous video-frame grabs next to WebRTC + ReplayKit. */
const URI_FILL_CONCURRENCY = 1;
/** Log every Nth uri-ok (full spam was drowning the JS thread mid-scrub). */
const URI_OK_LOG_EVERY = 8;
const REQUEST_THROTTLE_MS = 32;
/**
 * Dense scrub paint buckets (request path). Densify uses a coarser window —
 * full-clip 20fps prewarm jetsams dual-clip + WebRTC (ponytail ceiling).
 */
const CACHE_BUCKET_SEC = 0.05;
/** ±seconds around scrub/focus for background densify. */
/** ±3.6 s at 0.2 s spacing = 37 stills ≈ the cache size: no more generating stills only to evict them. */
export const FILMSTRIP_WINDOW_SEC = 3.6;
/** Max URI stills retained (Skia decode input). */
/** Was 80 per clip (160 decoded images with two clips): MOBILE-APPLICATION-12 crashed amid this decode load. */
export const FILMSTRIP_MAX_CACHE = 36;
/** Densify spacing inside the window (~5fps). */
export const FILMSTRIP_DENSE_BUCKET_SEC = 0.2;
const PREWARM_BATCH_BUDGET_MS = 4000;
const BUILD = "scrub-v8";

export type StripEntry = { atSec: number; uri: string };

export type ScrubThumbnailPump = {
  request: (sec: number) => void;
  /** Fill cache while idle so mid-scrub paint is O(1). Safe to call repeatedly. */
  prewarm: (durationSec: number) => void;
  clear: () => void;
  dispose: () => void;
  /** How many filmstrip cells are ready (tests / diagnostics). */
  cacheSize?: () => number;
  /** Snapshot of URI stills sorted by time (Skia decode input). */
  stripEntries?: () => StripEntry[];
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

/**
 * Worklet-safe nearest index into a times[] array.
 * Used by Skia overlay SharedValue reactions.
 */
export function nearestStripIndex(times: number[], sec: number): number {
  "worklet";
  if (!times || times.length === 0) return 0;
  const target = Math.max(0, sec);
  let best = 0;
  let bestDist = Math.abs(times[0]! - target);
  for (let i = 1; i < times.length; i++) {
    const d = Math.abs(times[i]! - target);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

export function filmstripTimes(durationSec: number): number[] {
  return filmstripTimesInWindow(durationSec, durationSec / 2);
}

/**
 * Densify only ±FILMSTRIP_WINDOW_SEC around focus at FILMSTRIP_DENSE_BUCKET_SEC.
 * Upgrade path: native continuous scrub decoder (no JPEG ring).
 */
export function filmstripTimesInWindow(
  durationSec: number,
  focusSec: number | null | undefined,
  windowSec = FILMSTRIP_WINDOW_SEC,
  bucketSec = FILMSTRIP_DENSE_BUCKET_SEC
): number[] {
  const d = Math.max(0, durationSec);
  if (d <= 0) return [0];
  const focus =
    focusSec != null && Number.isFinite(focusSec)
      ? Math.max(0, Math.min(d, focusSec))
      : d / 2;
  const lo = Math.max(0, focus - windowSec);
  const hi = Math.min(d, focus + windowSec);
  const out: number[] = [];
  for (let t = lo; t <= hi + 1e-6; t += bucketSec) {
    out.push(Number(Math.min(d, t).toFixed(3)));
  }
  if (out.length === 0) out.push(Number(focus.toFixed(3)));
  else if (out[out.length - 1]! < hi - 0.01) {
    out.push(Number(hi.toFixed(3)));
  }
  return out;
}

/** Fill nearest the scrub finger first so mid-drag stills densify where it matters. */
export function filmstripTimesNearFirst(
  durationSec: number,
  focusSec: number | null | undefined
): number[] {
  const times = filmstripTimesInWindow(durationSec, focusSec);
  if (focusSec == null || !Number.isFinite(focusSec)) return times;
  const focus = Math.max(0, focusSec);
  return [...times].sort(
    (a, b) => Math.abs(a - focus) - Math.abs(b - focus) || a - b
  );
}

/** First-pass seed (~5fps / 200ms) so still-only engages in ~1s with parallel fill. */
export function keyframeTimes(durationSec: number): number[] {
  const d = Math.max(0, durationSec);
  if (d <= 0) return [0];
  if (d < 0.4) return [0, Number(d.toFixed(3))];
  const step = d <= 12 ? 0.2 : Math.max(0.25, d / 20);
  const out: number[] = [];
  for (let t = 0; t <= d + 1e-6; t += step) {
    out.push(Number(Math.min(d, t).toFixed(3)));
  }
  if (out[out.length - 1]! < d - 0.01) out.push(Number(d.toFixed(3)));
  return out;
}

/**
 * Player first (clip already decoded), then budgeted URI.
 * Must never hang — a hung fetch freezes the whole scrub pump (`inFlight`).
 *
 * For remote https clips, prefer local-file URI thumbs (`preferFallback`) —
 * MediaMetadataRetriever over the network rarely finishes inside our budgets.
 */
export async function fetchScrubThumb(args: {
  player: PlayerLike;
  fallbackFetch?: ScrubThumbFallbackFetch | null;
  sec: number;
  cache?: Map<number, ScrubThumb>;
  budgetMs?: number;
  uriBudgetMs?: number;
  preferFallback?: boolean;
}): Promise<ScrubThumb | null> {
  const target = Math.max(0, args.sec);
  const bucket = scrubCacheBucket(target);
  const cached = args.cache?.get(bucket);
  if (cached) {
    return { ...cached, atSec: target };
  }

  const t0 = Date.now();
  const budget = args.budgetMs ?? PLAYER_THUMB_BUDGET_MS;
  const uriBudget = args.uriBudgetMs ?? URI_THUMB_BUDGET_MS;

  const tryFallback = async (): Promise<ScrubThumb | null> => {
    if (!args.fallbackFetch) return null;
    const result = await withBudget(args.fallbackFetch(target), uriBudget);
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
        budgetMs: uriBudget,
        ms: Date.now() - t0,
      },
      { key: "fetch" }
    );
    return null;
  };

  if (args.preferFallback && args.fallbackFetch) {
    const fromUri = await tryFallback();
    if (fromUri) return fromUri;
  }

  try {
    const thumbs = await withBudget(
      args.player.generateThumbnailsAsync(target, { maxWidth: THUMB_MAX_WIDTH }),
      budget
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

  if (!args.preferFallback) {
    const fromUri = await tryFallback();
    if (fromUri) return fromUri;
    if (!args.fallbackFetch) bumpScrubCounter("thumbNoFallback");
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
  /** Original media URI — used to await local cache before URI prewarm. */
  mediaUri?: string | null;
  /** Fired (debounced) when URI strip grows — Skia preload input. */
  onStripUpdate?: (entries: StripEntry[]) => void;
}): ScrubThumbnailPump {
  let disposed = false;
  let inFlight = false;
  let wantedSec: number | null = null;
  let throttleTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmTimer: ReturnType<typeof setTimeout> | null = null;
  let stripNotifyTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmBusy = false;
  let keyframesReady = false;
  let densifyComplete = false;
  let densifyAttempts = 0;
  let pendingPrewarmDuration: number | null = null;
  let lastDurationSec: number | null = null;
  const cache = new Map<number, ScrubThumb>();
  const preferUri = !!args.fallbackFetch;

  /** Drop farthest stills when over FILMSTRIP_MAX_CACHE (jetsam guard). */
  const pruneCacheNearFocus = (focusSec: number | null) => {
    if (cache.size <= FILMSTRIP_MAX_CACHE) return;
    const focus = focusSec ?? lastDurationSec ?? 0;
    const ranked = [...cache.entries()].sort(
      (a, b) =>
        Math.abs(a[1].atSec - focus) - Math.abs(b[1].atSec - focus) ||
        a[0] - b[0]
    );
    for (let i = FILMSTRIP_MAX_CACHE; i < ranked.length; i++) {
      cache.delete(ranked[i]![0]);
    }
    scheduleStripNotify();
  };

  const collectStripEntries = (): StripEntry[] => {
    const out: StripEntry[] = [];
    for (const thumb of cache.values()) {
      if (thumb.uri) out.push({ atSec: thumb.atSec, uri: thumb.uri });
    }
    out.sort((a, b) => a.atSec - b.atSec);
    return out;
  };

  const scheduleStripNotify = () => {
    if (!args.onStripUpdate || disposed) return;
    if (stripNotifyTimer != null) clearTimeout(stripNotifyTimer);
    stripNotifyTimer = setTimeout(() => {
      stripNotifyTimer = null;
      if (disposed) return;
      args.onStripUpdate?.(collectStripEntries());
    }, 50);
  };

  const paintNearestOrExact = (_sec: number): boolean => {
    // Mid-scrub: no React thumb paint — Skia overlay reads SharedValue + strip bitmaps.
    return cache.size > 0;
  };

  const absorbBatch = (times: number[], batch: Array<object> | null) => {
    if (!batch || batch.length === 0) return 0;
    let n = 0;
    for (let i = 0; i < Math.min(batch.length, times.length); i++) {
      const native = batch[i];
      const sec = times[i]!;
      if (native) {
        cache.set(scrubCacheBucket(sec), { native, atSec: sec });
        n += 1;
      }
    }
    if (n > 0) pruneCacheNearFocus(wantedSec);
    return n;
  };

  /**
   * Idle-only local URI filmstrip. Parallel full-await workers (no abort).
   * Mid-scrub must never call this (isActive bail).
   */
  const fillUriTimes = async (times: number[]) => {
    if (!args.fallbackFetch) return 0;
    if (args.mediaUri) {
      await ensureScrubClipCached(args.mediaUri);
      if (disposed) return 0;
    }
    const missing = times.filter((sec) => !cache.has(scrubCacheBucket(sec)));
    if (missing.length === 0) return 0;
    let added = 0;
    let cursor = 0;
    let okLog = 0;

    const prefetchUri = (uri: string) => {
      void import("expo-image")
        .then((m) => m.Image.prefetch(uri))
        .catch(() => undefined);
    };

    const worker = async () => {
      while (!disposed && !args.isActive()) {
        const i = cursor++;
        if (i >= missing.length) return;
        const sec = missing[i]!;
        const bucket = scrubCacheBucket(sec);
        if (cache.has(bucket)) continue;
        const t0 = Date.now();
        try {
          const result = await args.fallbackFetch!(sec);
          if (disposed || args.isActive()) return;
          if (result?.uri) {
            cache.set(bucket, { uri: result.uri, atSec: sec });
            added += 1;
            pruneCacheNearFocus(wantedSec ?? sec);
            scheduleStripNotify();
            prefetchUri(result.uri);
            okLog += 1;
            if (okLog === 1 || okLog % URI_OK_LOG_EVERY === 0) {
              logScrub(
                "thumb",
                "uri-ok",
                {
                  sec: Number(sec.toFixed(3)),
                  ms: Date.now() - t0,
                  strip: cache.size,
                  build: BUILD,
                },
                { key: "fill" }
              );
            }
          }
        } catch (e) {
          logScrub(
            "thumb",
            "uri-error",
            { sec: Number(sec.toFixed(3)), error: String(e), build: BUILD },
            { key: "fill" }
          );
        }
      }
    };

    const n = Math.min(URI_FILL_CONCURRENCY, missing.length);
    await Promise.all(Array.from({ length: n }, () => worker()));
    return added;
  };

  const seedKeyframes = async (durationSec: number) => {
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    // Fast pass (~400ms) so still-only usable in ~1s, then densify to 200ms.
    const coarse = (() => {
      const d = Math.max(0, durationSec);
      if (d <= 0) return [0];
      const out: number[] = [];
      for (let t = 0; t <= d + 1e-6; t += 0.4) {
        out.push(Number(Math.min(d, t).toFixed(3)));
      }
      if (out[out.length - 1]! < d - 0.01) out.push(Number(d.toFixed(3)));
      return out;
    })().filter((sec) => !cache.has(scrubCacheBucket(sec)));

    if (coarse.length > 0) {
      await fillUriTimes(coarse);
      if (cache.size > 0) {
        keyframesReady = true;
        logScrub(
          "thumb",
          "keyframes-ready",
          {
            cached: cache.size,
            steps: coarse.length,
            via: "uri-coarse",
            build: BUILD,
          },
          { force: true }
        );
      }
    }

    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }

    const keys = keyframeTimes(durationSec).filter(
      (sec) => !cache.has(scrubCacheBucket(sec))
    );
    if (keys.length > 0) {
      const viaUri = await fillUriTimes(keys);
      if (cache.size === 0 && !args.isActive()) {
        const batch = await withBudget(
          args.player.generateThumbnailsAsync(keys, {
            maxWidth: THUMB_MAX_WIDTH,
          }),
          Math.min(3000, 300 * keys.length)
        );
        absorbBatch(keys, batch);
      }
      keyframesReady = cache.size > 0;
      logScrub(
        "thumb",
        "keyframes-ready",
        {
          cached: cache.size,
          steps: keys.length,
          viaUri,
          via: cache.size > 0 ? "uri-seed" : "empty",
          build: BUILD,
        },
        { force: true }
      );
    } else {
      keyframesReady = cache.size > 0;
    }
  };

  const densifyFilmstrip = async (durationSec: number) => {
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    // Windowed densify only — full-clip 20fps stills jetsam dual-clip + WebRTC.
    const times = filmstripTimesNearFirst(durationSec, wantedSec).filter(
      (sec) => !cache.has(scrubCacheBucket(sec))
    );
    if (times.length > 0) {
      await fillUriTimes(times);
    }
    pruneCacheNearFocus(wantedSec);
    const windowed = filmstripTimesInWindow(durationSec, wantedSec);
    const needed = Math.max(8, Math.ceil(windowed.length * 0.6));
    densifyComplete = cache.size >= needed;
    logScrub(
      "thumb",
      "prewarm-done",
      {
        cached: cache.size,
        needed,
        window: windowed.length,
        complete: densifyComplete,
        via: "uri",
        build: BUILD,
      },
      { force: true }
    );
  };

  const runPrewarm = async (durationSec: number) => {
    if (disposed || prewarmBusy) return;
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    if (densifyComplete && keyframesReady) return;
    prewarmBusy = true;
    pendingPrewarmDuration = null;
    lastDurationSec = durationSec;
    const before = cache.size;
    logScrub(
      "thumb",
      "prewarm-start",
      {
        durationSec: Number(durationSec.toFixed(2)),
        keyframes: keyframeTimes(durationSec).length,
        densify: filmstripTimes(durationSec).length,
        scrubbing: false,
        preferUri,
        build: BUILD,
      },
      { force: true }
    );
    try {
      if (!keyframesReady) {
        await seedKeyframes(durationSec);
      }
      if (!densifyComplete && !args.isActive()) {
        await densifyFilmstrip(durationSec);
      } else if (!densifyComplete) {
        pendingPrewarmDuration = durationSec;
      }
    } finally {
      prewarmBusy = false;
      const progressed = cache.size > before;
      if (
        !disposed &&
        !densifyComplete &&
        densifyAttempts < 6 &&
        !args.isActive() &&
        (progressed || densifyAttempts < 2)
      ) {
        densifyAttempts += 1;
        pendingPrewarmDuration = durationSec;
        schedulePrewarm(durationSec);
      }
    }
  };

  const schedulePrewarm = (durationSec: number) => {
    if (disposed || densifyComplete) return;
    pendingPrewarmDuration = durationSec;
    if (prewarmTimer != null) clearTimeout(prewarmTimer);
    prewarmTimer = setTimeout(() => {
      prewarmTimer = null;
      if (args.isActive()) return;
      void runPrewarm(durationSec);
    }, keyframesReady ? 120 : 20);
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
          build: BUILD,
        },
        { key: "request" }
      );
      paintNearestOrExact(wantedSec);
    },
    prewarm(durationSec: number) {
      if (disposed || !Number.isFinite(durationSec) || durationSec <= 0) return;
      lastDurationSec = durationSec;
      if (densifyComplete && keyframesReady) return;
      if (args.isActive()) {
        pendingPrewarmDuration = durationSec;
        return;
      }
      schedulePrewarm(durationSec);
    },
    clear() {
      wantedSec = null;
      if (throttleTimer != null) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
      }
      args.onThumb(null);
      const resume = pendingPrewarmDuration ?? lastDurationSec;
      if (!densifyComplete && resume != null) {
        densifyAttempts = 0;
        schedulePrewarm(resume);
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
      if (stripNotifyTimer != null) {
        clearTimeout(stripNotifyTimer);
        stripNotifyTimer = null;
      }
      cache.clear();
      args.onThumb(null);
    },
    cacheSize: () => cache.size,
    stripEntries: () => collectStripEntries(),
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
 * Thumbnail stills from a disk URI.
 * Remote https:// is downloaded once into cache, then thumbnailed locally —
 * Network MediaMetadataRetriever is too slow for scrub filmstrips.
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

  const isRemote = /^https?:\/\//i.test(uri);
  if (isRemote) {
    // Kick download ASAP (practice + live ClipPlayer share this path).
    void ensureScrubClipCached(uri);
    logScrub(
      "thumb",
      "fallback-via-local-cache",
      { uriPrefix: uri.slice(0, 64) },
      { force: true }
    );
  }

  return async (sec: number) => {
    let source = uri;
    if (isRemote) {
      // Prefer sync hit — prewarm awaits ensure; mid-scrub must not block on download.
      source = getCachedScrubClipUri(uri) ?? "";
      if (!source) {
        void ensureScrubClipCached(uri);
        return null;
      }
    }
    const VideoThumbnails = await import("expo-video-thumbnails");
    // Lower quality = faster extract on Android (filmstrip is preview, not publish).
    const result = await VideoThumbnails.getThumbnailAsync(source, {
      time: Math.floor(Math.max(0, sec) * 1000),
      quality: 0.12,
    });
    return result?.uri ? { uri: result.uri } : null;
  };
}
