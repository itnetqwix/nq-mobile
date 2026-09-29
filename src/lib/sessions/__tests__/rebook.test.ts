import { sameTimeNextWeekIso } from "../rebook";

describe("sameTimeNextWeekIso", () => {
  const start = "2026-09-01T17:30:00.000Z";

  it("moves a recent lesson one week ahead", () => {
    expect(sameTimeNextWeekIso(start, Date.parse("2026-09-01T18:30:00Z"))).toBe(
      "2026-09-08T17:30:00.000Z"
    );
  });

  it("skips to the first future week for older lessons", () => {
    expect(sameTimeNextWeekIso(start, Date.parse("2026-09-20T09:00:00Z"))).toBe(
      "2026-09-22T17:30:00.000Z"
    );
  });

  it("rejects bad input", () => {
    expect(sameTimeNextWeekIso("nope")).toBeNull();
    expect(sameTimeNextWeekIso(undefined)).toBeNull();
  });
});
