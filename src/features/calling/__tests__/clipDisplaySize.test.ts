import {
  __resetClipDisplaySizeForTests,
  pickTrueDisplaySize,
  resolveClipDisplaySize,
} from "../clipDisplaySize";

beforeEach(() => __resetClipDisplaySizeForTests());

describe("pickTrueDisplaySize", () => {
  const raw = { width: 1920, height: 1080 };

  it("swaps a rotation-tagged portrait clip that reports landscape codec size", () => {
    expect(pickTrueDisplaySize(raw, { width: 1080, height: 1920 })).toEqual({
      width: 1080,
      height: 1920,
    });
  });

  it("keeps a genuinely landscape clip landscape", () => {
    expect(pickTrueDisplaySize(raw, { width: 1920, height: 1080 })).toEqual(raw);
    // scaled still
    expect(pickTrueDisplaySize(raw, { width: 960, height: 540 })).toEqual(raw);
  });

  it("rejects a still that matches neither orientation", () => {
    expect(pickTrueDisplaySize(raw, { width: 1000, height: 1000 })).toBeNull();
  });

  it("takes the still when the codec size is unknown", () => {
    expect(pickTrueDisplaySize(null, { width: 720, height: 1280 })).toEqual({
      width: 720,
      height: 1280,
    });
  });

  it("ignores empty stills", () => {
    expect(pickTrueDisplaySize(raw, { width: 0, height: 0 })).toBeNull();
    expect(pickTrueDisplaySize(raw, null)).toBeNull();
  });
});

describe("resolveClipDisplaySize", () => {
  it("decodes once per uri, even for concurrent callers", async () => {
    const getStill = jest.fn(async () => ({ width: 1080, height: 1920 }));
    const [a, b] = await Promise.all([
      resolveClipDisplaySize("u", getStill),
      resolveClipDisplaySize("u", getStill),
    ]);
    expect(a).toEqual(b);
    await resolveClipDisplaySize("u", getStill);
    expect(getStill).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures, so a later attempt can succeed", async () => {
    const getStill = jest
      .fn<Promise<{ width: number; height: number } | null>, [string]>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ width: 640, height: 360 });
    expect(await resolveClipDisplaySize("u", getStill)).toBeNull();
    expect(await resolveClipDisplaySize("u", getStill)).toEqual({ width: 640, height: 360 });
  });
});
