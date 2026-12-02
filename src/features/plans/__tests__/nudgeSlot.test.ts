import {
  claimNonUrgentSlot,
  firstReportThisSession,
  releaseNonUrgentSlot,
  resetNudgeSlotForTests,
} from "../nudgeSlot";
import { lessonWasUnrecorded } from "../lessonRecording";

beforeEach(resetNudgeSlotForTests);

describe("non-urgent slot", () => {
  it("lets only one card hold it and frees it on release", () => {
    const a = Symbol("a");
    const b = Symbol("b");
    expect(claimNonUrgentSlot(a)).toBe(true);
    expect(claimNonUrgentSlot(a)).toBe(true); // re-claim by the owner is fine
    expect(claimNonUrgentSlot(b)).toBe(false);
    releaseNonUrgentSlot(b); // a non-owner cannot free it
    expect(claimNonUrgentSlot(b)).toBe(false);
    releaseNonUrgentSlot(a);
    expect(claimNonUrgentSlot(b)).toBe(true);
  });
});

describe("firstReportThisSession", () => {
  it("is true once per key", () => {
    expect(firstReportThisSession("u1:pastDue:menu")).toBe(true);
    expect(firstReportThisSession("u1:pastDue:menu")).toBe(false);
    expect(firstReportThisSession("u1:pastDue:locker")).toBe(true);
  });
});

describe("lessonWasUnrecorded", () => {
  it("pitches recording only when the lesson was truly not recorded", () => {
    expect(lessonWasUnrecorded(null)).toBe(true);
    expect(lessonWasUnrecorded(undefined)).toBe(true);
    expect(lessonWasUnrecorded("off")).toBe(true);
    for (const s of ["uploaded", "recording", "declined", "failed", "pending_consent"]) {
      expect(lessonWasUnrecorded(s)).toBe(false);
    }
  });
});
