import {
  WAVEFORM_BARS,
  decodeWaveform,
  downsampleLevels,
  encodeWaveform,
  formatVoiceDuration,
  meteringToLevel,
} from "../voiceWaveform";

describe("meteringToLevel", () => {
  it("maps dBFS into 0..1 and ignores junk", () => {
    expect(meteringToLevel(0)).toBe(1);
    expect(meteringToLevel(-60)).toBe(0);
    expect(meteringToLevel(-160)).toBe(0);
    expect(meteringToLevel(undefined)).toBe(0);
    expect(meteringToLevel(Number.NaN)).toBe(0);
    expect(meteringToLevel(-30)).toBeCloseTo(0.25, 5);
  });
});

describe("downsampleLevels", () => {
  it("always returns the requested number of bars", () => {
    expect(downsampleLevels([0.1, 0.5, 0.9], WAVEFORM_BARS)).toHaveLength(WAVEFORM_BARS);
    expect(downsampleLevels(Array.from({ length: 600 }, (_, i) => (i % 10) / 10), WAVEFORM_BARS)).toHaveLength(
      WAVEFORM_BARS
    );
    expect(downsampleLevels([], 5)).toEqual([0, 0, 0, 0, 0]);
  });

  it("normalises so the loudest bar is 1", () => {
    const out = downsampleLevels([0.1, 0.2, 0.05, 0.1], 4);
    expect(Math.max(...out)).toBe(1);
  });
});

describe("encode/decode waveform", () => {
  it("round-trips within quantisation error and costs one char per bar", () => {
    const levels = [0, 0.25, 0.5, 0.75, 1];
    const enc = encodeWaveform(levels);
    expect(enc).toHaveLength(5);
    const dec = decodeWaveform(enc, 5);
    dec.forEach((v, i) => expect(v).toBeCloseTo(levels[i], 1));
  });

  it("falls back to a flat waveform for missing data and resizes odd lengths", () => {
    expect(decodeWaveform(undefined, 4)).toEqual([0.3, 0.3, 0.3, 0.3]);
    expect(decodeWaveform("0z", 4)).toHaveLength(4);
  });
});

describe("formatVoiceDuration", () => {
  it("formats m:ss", () => {
    expect(formatVoiceDuration(0)).toBe("0:00");
    expect(formatVoiceDuration(7_400)).toBe("0:07");
    expect(formatVoiceDuration(83_000)).toBe("1:23");
    expect(formatVoiceDuration(undefined)).toBe("0:00");
  });
});
