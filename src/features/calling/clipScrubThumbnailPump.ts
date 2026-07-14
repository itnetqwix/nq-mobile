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

const THUMB_MAX_WIDTH = 320;
/** Mid-drag single fetch — short so the pump stays responsive. */
const PLAYER_THUMB_BUDGET_MS = 180;
const URI_THUMB_BUDGET_MS = 400;
/**
 * expo-video-thumbnails routinely takes ~9s on Android and freezes UI.
 * Disable URI densify — player batch while idle only.
 */
const ENABLE_URI_GAP_FILL = false;
const URI_THUMB_PREWARM_BUDGET_MS = 1200;
/** Coalesce cold-fetch only. */
const REQUEST_THROTTLE_MS = 48;
/** ~200ms stills — coarser = cheaper prewarm, less hang risk. */
const CACHE_BUCKET_SEC = 0.2;
/** Batch densify wall clock. */
const PREWARM_BATCH_BUDGET_MS = 4000;
const URI_PREWARM_CONCURRENCY = 1;

export type ScrubThumbnailPump = {
  request: (sec: number) => void;
  /** Fill cache while idle so mid-scrub paint is O(1). Safe to call repeatedly. */
  prewarm: (durationSec: number) => void;
  clear: () => void;
  dispose: () => void;
  /** How many filmstrip cells are ready (tests / diagnostics). */
  cacheSize?: () => number;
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

/** Fill nearest the scrub finger first so mid-drag stills densify where it matters. */
export function filmstripTimesNearFirst(
  durationSec: number,
  focusSec: number | null | undefined
): number[] {
  const times = filmstripTimes(durationSec);
  if (focusSec == null || !Number.isFinite(focusSec)) return times;
  const focus = Math.max(0, focusSec);
  return [...times].sort(
    (a, b) => Math.abs(a - focus) - Math.abs(b - focus) || a - b
  );
}

/** Coarse first strip so an early drag still has frames to interpolate. */
export function keyframeTimes(durationSec: number): number[] {
  const d = Math.max(0, durationSec);
  if (d <= 0) return [0];
  if (d < 0.6) return [0, Number(d.toFixed(3))];
  // ~400ms seed — cheap enough not to hang Exo while idle.
  const step = d <= 6 ? 0.4 : Math.max(0.5, d / 10);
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
}): ScrubThumbnailPump {
  let disposed = false;
  let inFlight = false;
  let wantedSec: number | null = null;
  let throttleTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmTimer: ReturnType<typeof setTimeout> | null = null;
  let prewarmBusy = false;
  let keyframesReady = false;
  let densifyComplete = false;
  let densifyAttempts = 0;
  let pendingPrewarmDuration: number | null = null;
  let lastDurationSec: number | null = null;
  let lastPainted: ScrubThumb | null = null;
  const cache = new Map<number, ScrubThumb>();
  const preferUri = !!args.fallbackFetch;

  const paintNearestOrExact = (sec: number): boolean => {
    if (!args.isActive()) return false;
    const thumb = nearestCachedThumb(cache, sec);
    if (!thumb) {
      // Keep last still up — never flash back to a frozen decoder frame.
      if (lastPainted) {
        args.onThumb({ ...lastPainted, atSec: sec });
        return true;
      }
      return false;
    }
    lastPainted = thumb;
    args.onThumb(thumb);
    return true;
  };

  // Mid-scrub never fetches (hang guard). Idle prewarm fills via absorbBatch below.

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
    return n;
  };

  /** Gap fill — off by default; URI path hangs Android ~9s/frame. */
  const fillTimes = async (times: number[], uriBudget: number) => {
    if (!ENABLE_URI_GAP_FILL) return;
    const missing = times.filter((sec) => !cache.has(scrubCacheBucket(sec)));
    for (const sec of missing) {
      if (disposed || args.isActive()) return;
      await fetchScrubThumb({
        player: args.player,
        fallbackFetch: args.fallbackFetch,
        sec,
        cache,
        budgetMs: PLAYER_THUMB_BUDGET_MS,
        uriBudgetMs: uriBudget,
        preferFallback: true,
      });
    }
  };

  const seedKeyframes = async (durationSec: number) => {
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    const keys = keyframeTimes(durationSec).filter(
      (sec) => !cache.has(scrubCacheBucket(sec))
    );
    if (keys.length === 0) {
      keyframesReady = cache.size > 0;
      return;
    }
    const batch = await withBudget(
      args.player.generateThumbnailsAsync(keys, { maxWidth: THUMB_MAX_WIDTH }),
      Math.min(4000, 450 * keys.length)
    );
    absorbBatch(keys, batch);
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
    }
    keyframesReady = cache.size > 0;
    logScrub(
      "thumb",
      "keyframes-ready",
      {
        cached: cache.size,
        steps: keys.length,
        via: "player",
        build: "scrub-v4",
      },
      { force: true }
    );
  };

  const densifyFilmstrip = async (durationSec: number) => {
    if (args.isActive()) {
      pendingPrewarmDuration = durationSec;
      return;
    }
    const times = filmstripTimes(durationSec);
    const chronological = times.filter((sec) => !cache.has(scrubCacheBucket(sec)));
    if (chronological.length > 0) {
      const batch = await withBudget(
        args.player.generateThumbnailsAsync(chronological, {
          maxWidth: THUMB_MAX_WIDTH,
        }),
        PREWARM_BATCH_BUDGET_MS
      );
      absorbBatch(chronological, batch);
      if (args.isActive()) {
        pendingPrewarmDuration = durationSec;
        return;
      }
    }
    if (ENABLE_URI_GAP_FILL && cache.size < Math.ceil(times.length * 0.7)) {
      await fillTimes(times, URI_THUMB_PREWARM_BUDGET_MS);
    }
    const needed = Math.max(6, Math.ceil(times.length * 0.5));
    densifyComplete = cache.size >= needed;
    logScrub(
      "thumb",
      "prewarm-done",
      {
        cached: cache.size,
        needed,
        complete: densifyComplete,
        via: "player",
        build: "scrub-v4",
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
    logScrub(
      "thumb",
      "prewarm-start",
      {
        durationSec: Number(durationSec.toFixed(2)),
        keyframes: keyframeTimes(durationSec).length,
        densify: filmstripTimes(durationSec).length,
        scrubbing: false,
        preferUri,
        build: "scrub-v4",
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
      if (
        !disposed &&
        !densifyComplete &&
        densifyAttempts < 4 &&
        !args.isActive()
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
    }, keyframesReady ? 200 : 40);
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
          build: "scrub-v4",
        },
        { key: "request" }
      );
      // Mid-scrub: paint cache only. Never kick MMR/URI mid-drag (hang fix).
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
      lastPainted = null;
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
      lastPainted = null;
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
    cacheSize: () => cache.size,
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
      quality: 0.22,
    });
    return result?.uri ? { uri: result.uri } : null;
  };
}
