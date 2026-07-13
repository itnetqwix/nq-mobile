/**
 * Web portrait-calling parity: HTML range seek sets video.currentTime in the same
 * tick as the drag. React seekHint is too slow for frame-accurate scrub — this bus
 * delivers progress to ClipPlayer imperatively (trainer local + trainee socket).
 */

export type ClipScrubEvent = {
  /** Empty / omitted = apply to all panes (locked dual / both). */
  videoId?: string;
  progressSec: number;
  scrubbing: boolean;
  lockProgresses?: [number, number];
  both?: boolean;
};

type Listener = (event: ClipScrubEvent) => void;

const listeners = new Set<Listener>();

export function publishClipScrub(event: ClipScrubEvent): void {
  if (!Number.isFinite(event.progressSec)) return;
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
