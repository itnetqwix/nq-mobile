/**
 * Clip picker multi-select: up to `max` clips, FIFO replace when full.
 * Order in the array = selection order (oldest first).
 */
export function nextClipSelection(
  prev: readonly string[],
  id: string,
  max = 2
): string[] {
  const idx = prev.indexOf(id);
  if (idx >= 0) {
    return prev.filter((_, i) => i !== idx);
  }
  if (prev.length < max) {
    return [...prev, id];
  }
  // At max: drop oldest, append new.
  return [...prev.slice(1), id];
}

/** Clip picker grid: 3 columns on every phone width (values mirror `space.sm/md/xs`). */
export const CLIP_GRID = { columns: 3, gap: 8, pad: 16, cardPad: 4 } as const;

export function clipCardMetrics(windowWidth: number) {
  const { columns, gap, pad, cardPad } = CLIP_GRID;
  const cardWidth = Math.floor((windowWidth - pad * 2 - gap * (columns - 1)) / columns);
  const thumbHeight = Math.round((cardWidth - cardPad * 2) * 0.75);
  return { cardWidth, thumbHeight };
}
