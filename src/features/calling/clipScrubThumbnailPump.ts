/**
 * Mobile stand-in for web `video.currentTime = progress` paint while scrubbing.
 *
 * HTML video paints on currentTime; RN Exo/AVPlayer often will not while paused.
 * Mid-drag we show still frames. URI thumbs are primary (screenshot stack);
 * player.generateThumbnailsAsync is optional and never blocks the pump.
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

const THUMB_MAX_WIDTH = 640;
/** Don't wait forever on generateThumbnailsAsync (it often hangs on Android). */
const PLAYER_THUMB_BUDGET_MS = 120;

export type ScrubThumbnailPump = {
  request: (sec: number) => void;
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

/**
 * URI first (works for screenshots), then a short player-thumb attempt.
 * Must never hang — a hung fetch freezes the whole scrub pump (`inFlight`).
 */
export async function fetchScrubThumb(args: {
  player: PlayerLike;
  fallbackFetch?: ScrubThumbFallbackFetch | null;
  sec: number;
}): Promise<ScrubThumb | null> {
  const target = Math.max(0, args.sec);
  const t0 = Date.now();

  if (args.fallbackFetch) {
    try {
      const result = await args.fallbackFetch(target);
      if (result?.uri) {
        logScrub(
          "thumb",
          "uri-ok",
          { sec: Number(target.toFixed(3)), ms: Date.now() - t0 },
          { key: "fetch" }
        );
        return { uri: result.uri, atSec: target };
      }
      logScrub(
        "thumb",
        "uri-empty",
        { sec: Number(target.toFixed(3)), ms: Date.now() - t0 },
        { force: true }
      );
    } catch (e) {
      logScrub(
        "thumb",
        "uri-error",
        { sec: Number(target.toFixed(3)), error: String(e), ms: Date.now() - t0 },
        { force: true }
      );
    }
  } else {
    bumpScrubCounter("thumbNoFallback");
    logScrub(
      "thumb",
      "no-uri-fallback",
      { sec: Number(target.toFixed(3)) },
      { force: true }
    );
  }

  try {
    const thumbs = await withBudget(
      args.player.generateThumbnailsAsync(target, { maxWidth: THUMB_MAX_WIDTH }),
      PLAYER_THUMB_BUDGET_MS
    );
    const native = thumbs?.[0];
    if (native) {
      logScrub(
        "thumb",
        "player-ok",
        { sec: Number(target.toFixed(3)), ms: Date.now() - t0 },
        { key: "fetch" }
      );
      return { native, atSec: target };
    }
    logScrub(
      "thumb",
      "player-empty-or-timeout",
      { sec: Number(target.toFixed(3)), budgetMs: PLAYER_THUMB_BUDGET_MS, ms: Date.now() - t0 },
      { force: true }
    );
  } catch (e) {
    logScrub(
      "thumb",
      "player-error",
      { sec: Number(target.toFixed(3)), error: String(e) },
      { force: true }
    );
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
        });
        if (disposed || !args.isActive()) break;
        if (thumb) args.onThumb(thumb);
        if (
          wantedSec == null ||
          !Number.isFinite(wantedSec) ||
          Math.abs(wantedSec - target) < 0.05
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
        Math.abs(wantedSec - target) >= 0.05
      ) {
        void run();
      }
    }
  };

  return {
    request(sec: number) {
      if (disposed || !Number.isFinite(sec)) return;
      wantedSec = Math.max(0, sec);
      bumpScrubCounter("thumbRequest");
      logScrub(
        "thumb",
        "pump-request",
        { sec: Number(wantedSec.toFixed(3)), inFlight },
        { key: "request" }
      );
      void run();
    },
    clear() {
      wantedSec = null;
      args.onThumb(null);
    },
    dispose() {
      disposed = true;
      wantedSec = null;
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
  return async (sec: number) => {
    const VideoThumbnails = await import("expo-video-thumbnails");
    const result = await VideoThumbnails.getThumbnailAsync(uri, {
      time: Math.floor(Math.max(0, sec) * 1000),
      quality: 0.5,
    });
    return result?.uri ? { uri: result.uri } : null;
  };
}
