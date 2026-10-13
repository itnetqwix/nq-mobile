import { buildPreviewSources } from "../screenshotPreviewSources";

describe("buildPreviewSources", () => {
  const cdn = "https://data.netqwix.com/game-plan/a.jpg";
  const s3 = "https://bucket.s3.amazonaws.com/game-plan/a.jpg";

  it("tries the on-device photo first, then CDN, then the bucket", () => {
    expect(
      buildPreviewSources({ localUri: "file:///x/a.jpg", uri: cdn, fallbackUri: s3 })
    ).toEqual(["file:///x/a.jpg", cdn, s3]);
  });

  it("drops empties and duplicates", () => {
    expect(buildPreviewSources({ localUri: null, uri: cdn, fallbackUri: cdn })).toEqual([cdn]);
    expect(buildPreviewSources({ uri: "", fallbackUri: undefined })).toEqual([]);
  });

  it("retries remote only, cache-busted, so a stale miss isn't served again", () => {
    expect(
      buildPreviewSources({ localUri: "file:///x/a.jpg", uri: cdn, fallbackUri: s3, attempt: 2 })
    ).toEqual([`${cdn}?nq_retry=2`, `${s3}?nq_retry=2`]);
    expect(buildPreviewSources({ uri: `${cdn}?v=1`, attempt: 1 })).toEqual([
      `${cdn}?v=1&nq_retry=1`,
    ]);
  });
});
