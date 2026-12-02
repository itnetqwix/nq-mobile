import { isCloudflareEdgeStatus, isSoft401Path } from "../axiosAuthMeta";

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

describe("isSoft401Path", () => {
  it("never signs the user out because an optional prompt-memory read returned 401", () => {
    expect(isSoft401Path("/analytics/store-review-state")).toBe(true);
    expect(isSoft401Path("/analytics/plan-nudge-state?x=1")).toBe(true);
  });
  it("does not soften ordinary authenticated routes", () => {
    expect(isSoft401Path("/user/storage")).toBe(false);
  });
});
