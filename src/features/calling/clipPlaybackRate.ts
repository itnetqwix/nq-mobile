/** Trainer-controlled clip speeds — synced per videoId over ON_VIDEO_PLAYBACK_RATE. */
export const CLIP_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5] as const;

export type ClipPlaybackRate = (typeof CLIP_PLAYBACK_RATES)[number];

export function normalizeClipPlaybackRate(value: unknown): ClipPlaybackRate {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  let best: ClipPlaybackRate = 1;
  let bestDist = Infinity;
  for (const r of CLIP_PLAYBACK_RATES) {
    const d = Math.abs(r - n);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

export function nextClipPlaybackRate(current: unknown): ClipPlaybackRate {
  const cur = normalizeClipPlaybackRate(current);
  const idx = CLIP_PLAYBACK_RATES.indexOf(cur);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % CLIP_PLAYBACK_RATES.length;
  return CLIP_PLAYBACK_RATES[nextIdx]!;
}

export function formatClipPlaybackRate(rate: unknown): string {
  const r = normalizeClipPlaybackRate(rate);
  return r === 1 ? "1x" : `${r}x`;
}
