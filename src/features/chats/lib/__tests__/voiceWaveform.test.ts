import {
  downsampleLevels,
  formatVoiceDuration,
  meteringToLevel,
  placeholderWaveform,
  VOICE_WAVEFORM_BARS,
  waveformFromMeta,
  waveformToMeta,
} from "../voiceWaveform";

describe("voiceWaveform", () => {
  it("maps dBFS metering into 0..1 and ignores bad input", () => {
    expect(meteringToLevel(0)).toBe(1);
    expect(meteringToLevel(-60)).toBe(0);
    expect(meteringToLevel(-160)).toBe(0);
    expect(meteringToLevel(undefined)).toBe(0);
    expect(meteringToLevel(Number.NaN)).toBe(0);
  });

  it("downsamples to exactly N bars with the peak stretched to 1", () => {
    const out = downsampleLevels(Array.from({ length: 200 }, (_, i) => (i % 10) / 40), 48);
    expect(out).toHaveLength(48);
    expect(Math.max(...out)).toBeCloseTo(1, 5);
    expect(downsampleLevels([], 5)).toEqual([0, 0, 0, 0, 0]);
  });

  it("round-trips through the wire format used in message meta", () => {
    const levels = Array.from({ length: VOICE_WAVEFORM_BARS }, (_, i) => i / (VOICE_WAVEFORM_BARS - 1));
    const wire = waveformToMeta(levels);
    expect(wire.every((n) => Number.isInteger(n) && n >= 0 && n <= 100)).toBe(true);
    const back = waveformFromMeta(wire)!;
    expect(back).toHaveLength(VOICE_WAVEFORM_BARS);
    expect(back[VOICE_WAVEFORM_BARS - 1]).toBeCloseTo(1, 1);
  });

  it("resamples a differently sized stored waveform and rejects junk", () => {
    expect(waveformFromMeta(Array.from({ length: 20 }, () => 50))).toHaveLength(VOICE_WAVEFORM_BARS);
    expect(waveformFromMeta(null)).toBeNull();
    expect(waveformFromMeta([5])).toBeNull();
  });

  it("gives older notes a stable, non-flat placeholder", () => {
    const a = placeholderWaveform("https://x/a.m4a");
    expect(a).toEqual(placeholderWaveform("https://x/a.m4a"));
    expect(a).not.toEqual(placeholderWaveform("https://x/b.m4a"));
    expect(Math.min(...a)).toBeGreaterThan(0.2);
  });

  it("formats durations", () => {
    expect(formatVoiceDuration(0)).toBe("0:00");
    expect(formatVoiceDuration(7_400)).toBe("0:07");
    expect(formatVoiceDuration(83_000)).toBe("1:23");
    expect(formatVoiceDuration(null)).toBe("0:00");
  });
});
