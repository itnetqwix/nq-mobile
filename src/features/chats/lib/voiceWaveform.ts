/**
 * Pure helpers for chat voice notes: recorder metering -> waveform, the compact wire
 * format sent in `meta.waveform` (integers 0..100, validated server-side), and durations.
 *
 * Note: `features/ai/voiceWaveform.ts` has a similar set for the assistant chat; the two can
 * be merged into a shared module once that work lands.
 */

/** Bars drawn in a voice bubble and sent to the server (server accepts 8..100). */
export const VOICE_WAVEFORM_BARS = 48;
/** Clips shorter than this are treated as an accidental tap. */
export const MIN_VOICE_NOTE_MS = 1000;
/** Longest voice note (matches the server cap in `sanitizeChatMeta`). */
export const MAX_VOICE_NOTE_MS = 5 * 60 * 1000;

/** `expo-audio` metering is dBFS (about -160..0). Speech sits roughly in -50..-5. */
export function meteringToLevel(db: number | undefined | null): number {
  if (typeof db !== "number" || !Number.isFinite(db)) return 0;
  const clamped = Math.max(-60, Math.min(0, db));
  return Math.pow((clamped + 60) / 60, 2);
}

/** Average `levels` (0..1) into exactly `bars` buckets, stretched so the peak is full height. */
export function downsampleLevels(levels: readonly number[], bars: number = VOICE_WAVEFORM_BARS): number[] {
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
  const peak = Math.max(...out, 0.001);
  return out.map((v) => Math.min(1, v / peak));
}

/** Levels (0..1) -> integers 0..100 for `meta.waveform`. */
export function waveformToMeta(levels: readonly number[]): number[] {
  return levels.map((v) => Math.max(0, Math.min(100, Math.round((Number.isFinite(v) ? v : 0) * 100))));
}

/** `meta.waveform` (0..100) -> levels 0..1 resampled to `bars`; null when absent/invalid. */
export function waveformFromMeta(raw: unknown, bars: number = VOICE_WAVEFORM_BARS): number[] | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const levels = raw.map((n) => {
    const v = Number(n);
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 0;
  });
  return levels.length === bars ? levels : downsampleLevels(levels, bars);
}

/**
 * Stable placeholder bars for notes with no stored waveform (older messages): derived from
 * the URI so the same note always looks the same, never flat.
 */
export function placeholderWaveform(seed: string, bars: number = VOICE_WAVEFORM_BARS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out.push(0.25 + (((h >>> 0) % 1000) / 1000) * 0.65);
  }
  return out;
}

/** 0 -> "0:00", 7_400 -> "0:07", 83_000 -> "1:23". */
export function formatVoiceDuration(ms: number | undefined | null): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms as number) ? (ms as number) : 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
