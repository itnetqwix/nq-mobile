/**
 * Pure helpers for the assistant's voice messages: turning recorder metering into a waveform,
 * packing it into a few bytes for SecureStore, and formatting durations.
 */

/** Bars drawn in a voice bubble and kept in history. */
export const WAVEFORM_BARS = 40;
/** Clips shorter than this are treated as an accidental tap. */
export const MIN_VOICE_MS = 1000;
/** Longest clip we record. */
export const MAX_VOICE_MS = 60_000;

/** `expo-audio` metering is dBFS (about -160..0). Speech sits roughly in -50..-5. */
export function meteringToLevel(db: number | undefined | null): number {
  if (typeof db !== "number" || !Number.isFinite(db)) return 0;
  const clamped = Math.max(-60, Math.min(0, db));
  // Squared so quiet room noise stays low and speech peaks stand out.
  return Math.pow((clamped + 60) / 60, 2);
}

/** Average `levels` (0..1) into exactly `bars` buckets. */
export function downsampleLevels(levels: number[], bars: number = WAVEFORM_BARS): number[] {
  if (bars <= 0) return [];
  if (levels.length === 0) return new Array(bars).fill(0);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const start = Math.floor((i * levels.length) / bars);
    const end = Math.max(start + 1, Math.floor(((i + 1) * levels.length) / bars));
    let sum = 0;
    let n = 0;
    for (let j = start; j < end && j < levels.length; j++) {
      sum += levels[j];
      n++;
    }
    out.push(n ? sum / n : 0);
  }
  // Stretch so the loudest bar is full height; a quiet recording would otherwise look flat.
  const peak = Math.max(...out, 0.001);
  return out.map((v) => Math.min(1, v / peak));
}

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"; // 36 steps

/** Pack levels (0..1) into one base-36 character each, so 40 bars cost 40 bytes. */
export function encodeWaveform(levels: number[]): string {
  return levels
    .map((v) => ALPHABET[Math.max(0, Math.min(35, Math.round((Number.isFinite(v) ? v : 0) * 35)))])
    .join("");
}

export function decodeWaveform(encoded: string | undefined | null, bars: number = WAVEFORM_BARS): number[] {
  if (!encoded) return new Array(bars).fill(0.3);
  const levels = Array.from(encoded).map((ch) => {
    const idx = ALPHABET.indexOf(ch.toLowerCase());
    return idx < 0 ? 0 : idx / 35;
  });
  return levels.length === bars ? levels : downsampleLevels(levels, bars);
}

/** 0 -> "0:00", 7_400 -> "0:07", 83_000 -> "1:23". */
export function formatVoiceDuration(ms: number | undefined | null): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms as number) ? (ms as number) : 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
