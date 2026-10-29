import { formatLockWait } from "../hooks/useLoginLockout";

describe("formatLockWait", () => {
  it("formats seconds and minutes", () => {
    expect(formatLockWait(1)).toBe("1 second");
    expect(formatLockWait(45)).toBe("45 seconds");
    expect(formatLockWait(60)).toBe("1 minute");
    expect(formatLockWait(121)).toBe("3 minutes");
  });
});
