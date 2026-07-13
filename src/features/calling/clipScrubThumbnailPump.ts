/**
 * While dragging the timeline, ExoPlayer/AVPlayer often won't paint under RN transforms.
 * Prefer player.generateThumbnailsAsync; fall back to a URI thumbnail fetcher when provided.
 *
 * Jest-safe: no expo imports at module top level — callers pass `fallbackFetch`.
 */

export type ScrubThumb = {
  atSec: number;
  /** SharedRef from generateThumbnailsAsync (expo-image source). */
  native?: unknown;
  /** file:// / https:// from URI thumbnail fallback. */
  uri?: string;
};

type PlayerLike = {
  generateThumbnailsAsync: (
    times: number | number[],
    options?: { maxWidth?: number; maxHeight?: number }
  ) => Promise<Array<object>>;
};

const THUMB_MAX_WIDTH = 720;

export type ScrubThumbnailPump = {
  /** Request a frame at `sec` (latest wins while a decode is in flight). */
  request: (sec: number) => void;
  /** Clear the visible thumb (scrub ended) without disposing the pump. */
  clear: () => void;
  /** Tear down — call on player unmount / uri change. */
  dispose: () => void;
};

export type ScrubThumbFallbackFetch = (
  sec: number
) => Promise<{ uri: string } | null>;

async function fetchScrubThumb(args: {
  player: PlayerLike;
  fallbackFetch?: ScrubThumbFallbackFetch | null;
  sec: number;
}): Promise<ScrubThumb | null> {
  const target = Math.max(0, args.sec);
  try {
    const thumbs = await args.player.generateThumbnailsAsync(target, {
      maxWidth: THUMB_MAX_WIDTH,
    });
    const native = thumbs?.[0];
    if (native) return { native, atSec: target };
  } catch {
    /* fall through — remote/HLS often throws here while paused */
  }

  if (!args.fallbackFetch) return null;
  try {
    const result = await args.fallbackFetch(target);
    if (result?.uri) return { uri: result.uri, atSec: target };
  } catch {
    /* native may throw while source reloads */
  }
  return null;
}

/**
 * Serial thumbnail pump: always converges on the latest requested second.
 */
export function createScrubThumbnailPump(args: {
  player: PlayerLike;
  isActive: () => boolean;
  onThumb: (thumb: ScrubThumb | null) => void;
  /** Optional URI/file thumbnail fetch when player thumbs fail. */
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
          Math.abs(wantedSec - target) < 0.001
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
        Math.abs(wantedSec - target) >= 0.001
      ) {
        void run();
      }
    }
  };

  return {
    request(sec: number) {
      if (disposed || !Number.isFinite(sec)) return;
      wantedSec = Math.max(0, sec);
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

/** Jest-safe: pick Image source for a scrub thumb. */
export function scrubThumbImageSource(
  thumb: ScrubThumb | null | undefined
): unknown | { uri: string } | null {
  if (!thumb) return null;
  if (thumb.uri) return { uri: thumb.uri };
  if (thumb.native != null) return thumb.native;
  return null;
}

/** Build a fallbackFetch bound to a clip media URI (uses expo-video-thumbnails). */
export function createUriScrubThumbFallback(
  mediaUri: string | null | undefined
): ScrubThumbFallbackFetch | null {
  const uri = String(mediaUri ?? "").trim();
  if (!uri || uri.startsWith("content://")) return null;
  return async (sec: number) => {
    const VideoThumbnails = await import("expo-video-thumbnails");
    const result = await VideoThumbnails.getThumbnailAsync(uri, {
      time: Math.floor(Math.max(0, sec) * 1000),
      quality: 0.7,
    });
    return result?.uri ? { uri: result.uri } : null;
  };
}
