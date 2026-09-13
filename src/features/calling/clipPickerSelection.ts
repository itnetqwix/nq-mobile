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
