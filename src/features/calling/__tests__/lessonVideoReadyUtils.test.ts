import {
  clampSeekToBufferedEnd,
  isBufferReady,
  MIN_BUFFER_SECONDS,
} from "../lessonVideoReadyUtils";

describe("lessonVideoReadyUtils", () => {
  it("clamps seek into buffered end", () => {
    expect(clampSeekToBufferedEnd(40, 25, 60)).toBe(25);
    expect(clampSeekToBufferedEnd(10, 25, 60)).toBe(10);
    expect(clampSeekToBufferedEnd(10, null, 60)).toBe(10);
    expect(clampSeekToBufferedEnd(-1, 25, 60)).toBe(0);
    expect(clampSeekToBufferedEnd(90, 80, 60)).toBe(60);
  });

  it("leaves headroom for remote sync seeks", () => {
    expect(clampSeekToBufferedEnd(40, 25, 60, 0.5)).toBe(24.5);
    expect(clampSeekToBufferedEnd(10, 25, 60, 0.5)).toBe(10);
  });

  it("requires min buffer ahead when marked ready", () => {
    expect(
      isBufferReady({ ready: true, bufferedAhead: MIN_BUFFER_SECONDS })
    ).toBe(true);
    expect(isBufferReady({ ready: true, bufferedAhead: 1 })).toBe(false);
    expect(
      isBufferReady({ ready: false, bufferedAhead: MIN_BUFFER_SECONDS })
    ).toBe(false);
  });
});
