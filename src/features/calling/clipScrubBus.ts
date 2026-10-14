/**
 * Web portrait-calling parity: HTML range seek sets video.currentTime in the same
 * tick as the drag. React seekHint is too slow for frame-accurate scrub — this bus
 * delivers progress to ClipPlayer imperatively (trainer local + trainee socket).
 */

import { bumpScrubCounter, logScrub } from "./clipScrubDebug";

export type ClipScrubEvent = {
  /** Empty / omitted = apply to all panes (locked dual / both). */
  videoId?: string;
  progressSec: number;
  scrubbing: boolean;
  /** Explicit play state on a scrub commit; overrides a possibly stale local `isPlaying`. */
  playing?: boolean;
  lockProgresses?: [number, number];
  both?: boolean;
};

type Listener = (event: ClipScrubEvent) => void;

const listeners = new Set<Listener>();

export function publishClipScrub(event: ClipScrubEvent): void {
  if (!Number.isFinite(event.progressSec)) return;
  bumpScrubCounter("busPublish");
  logScrub(
    "bus",
    "publish",
    {
      progressSec: Number(event.progressSec.toFixed(3)),
      scrubbing: event.scrubbing,
      videoId: event.videoId ?? null,
      both: event.both === true,
      listeners: listeners.size,
      lock: event.lockProgresses
        ? [
            Number(event.lockProgresses[0].toFixed(3)),
            Number(event.lockProgresses[1].toFixed(3)),
          ]
        : null,
    },
    { key: event.videoId ?? "all" }
  );
  listeners.forEach((fn) => {
    try {
      fn(event);
    } catch {
      /* ignore listener errors */
    }
  });
}

export function subscribeClipScrub(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Practice panes use stable synthetic ids (no locker clip id required). */
export function practiceScrubVideoId(pane: 0 | 1): string {
  return `practice-pane-${pane}`;
}
