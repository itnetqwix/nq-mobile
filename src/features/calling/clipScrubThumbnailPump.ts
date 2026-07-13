/**
 * While dragging the timeline, ExoPlayer often won't paint under RN transforms.
 * Pump frames via the loaded player's generateThumbnailsAsync (expo-image source).
 */

export type ScrubThumb = {
  native: unknown;
  atSec: number;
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

/**
 * Serial thumbnail pump: always converges on the latest requested second.
 */
export function createScrubThumbnailPump(args: {
  player: PlayerLike;
  isActive: () => boolean;
  onThumb: (thumb: ScrubThumb | null) => void;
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
        const thumbs = await args.player.generateThumbnailsAsync(target, {
          maxWidth: THUMB_MAX_WIDTH,
        });
        if (disposed || !args.isActive()) break;
        const native = thumbs?.[0];
        if (native) args.onThumb({ native, atSec: target });
        if (
          wantedSec == null ||
          !Number.isFinite(wantedSec) ||
          Math.abs(wantedSec - target) < 0.001
        ) {
          break;
        }
        target = wantedSec;
      }
    } catch {
      /* native may throw while source reloads */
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
