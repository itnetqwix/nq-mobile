/**
 * Guard: lock-mode socket aliases + locked seek payload stay web-compatible.
 */
import { buildLockModeFields, readLockMode } from "../clipEvents";
import { buildLockedSeekSocketPayload } from "../clipSeekSync";

describe("locked clip socket parity", () => {
  it("emits all lock aliases web/mobile understand", () => {
    const on = buildLockModeFields(true);
    expect(on).toEqual({
      lockMode: true,
      isLocked: true,
      locked: true,
      isLockMode: true,
    });
    expect(readLockMode(on)).toBe(true);
    expect(readLockMode({ lockMode: false })).toBe(false);
    expect(readLockMode({ isLocked: true })).toBe(true);
    expect(readLockMode({ locked: true })).toBe(true);
    expect(readLockMode({ isLockMode: true })).toBe(true);
  });

  it("locked scrub payload includes both + lockProgresses + scrubbing", () => {
    const payload = buildLockedSeekSocketPayload({
      videoId: "c0",
      progress: 4.2,
      lockProgresses: [4.2, 1.1],
      scrubbing: true,
      sessionId: "s1",
      userInfo: { from_user: "a", to_user: "b" },
    });
    expect(payload).toMatchObject({
      both: true,
      progress: 4.2,
      lockProgresses: [4.2, 1.1],
      scrubbing: true,
      sessionId: "s1",
    });
  });
});
