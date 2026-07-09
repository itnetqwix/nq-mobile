import {
  friendStorageUsagePercent,
  wouldExceedFriendStorage,
} from "../friendUploadStorageLogic";
import { formatStorageGb } from "../../../lib/storageLimits";

describe("friendUploadStorage", () => {
  it("detects when upload would exceed friend quota", () => {
    expect(
      wouldExceedFriendStorage({ usedBytes: 1.9 * 1024 ** 3, quotaBytes: 2 * 1024 ** 3 }, 200 * 1024 ** 2)
    ).toBe(true);
    expect(
      wouldExceedFriendStorage({ usedBytes: 500 * 1024 ** 2, quotaBytes: 2 * 1024 ** 3 }, 100 * 1024 ** 2)
    ).toBe(false);
  });

  it("computes usage percent capped at 100", () => {
    expect(
      friendStorageUsagePercent({ usedBytes: 1 * 1024 ** 3, quotaBytes: 2 * 1024 ** 3 })
    ).toBe(50);
    expect(
      friendStorageUsagePercent({ usedBytes: 3 * 1024 ** 3, quotaBytes: 2 * 1024 ** 3 })
    ).toBe(100);
  });

  it("formats storage sizes for display", () => {
    expect(formatStorageGb(2 * 1024 ** 3)).toBe("2.00 GB");
    expect(formatStorageGb(50 * 1024 ** 2)).toMatch(/MB/);
  });
});
