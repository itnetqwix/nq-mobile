/** Pure blank-frame heuristics (no native deps — unit-testable). */

/** Mean luminance below this (0–255) counts as a blank black frame. */
export const BLANK_CAPTURE_MAX_MEAN_LUMA = 22;

/** Sample stride when averaging pixels (keeps the check cheap). */
export const SAMPLE_STRIDE = 16;

export function meanLuminanceFromRgba(
  rgba: ArrayLike<number>,
  stride = SAMPLE_STRIDE
): number {
  const len = rgba.length;
  if (len < 4) return 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 2 < len; i += 4 * stride) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    sum += 0.299 * r + 0.587 * g + 0.114 * b;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

export function isNearlyBlankLuminance(
  meanLuma: number,
  maxMean = BLANK_CAPTURE_MAX_MEAN_LUMA
): boolean {
  return meanLuma < maxMean;
}
