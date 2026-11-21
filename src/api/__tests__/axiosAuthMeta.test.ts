import { isCloudflareEdgeStatus } from "../axiosAuthMeta";

describe("isCloudflareEdgeStatus", () => {
  it("matches Cloudflare origin-down codes", () => {
    for (const status of [520, 522, 523, 524, 525]) {
      expect(isCloudflareEdgeStatus(status)).toBe(true);
    }
  });

  it("ignores origin 5xx and 4xx", () => {
    expect(isCloudflareEdgeStatus(500)).toBe(false);
    expect(isCloudflareEdgeStatus(503)).toBe(false);
    expect(isCloudflareEdgeStatus(404)).toBe(false);
    expect(isCloudflareEdgeStatus(undefined)).toBe(false);
  });
});
