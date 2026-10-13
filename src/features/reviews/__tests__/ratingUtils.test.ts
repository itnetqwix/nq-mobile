import { initialsOf, ratingDistribution, ratingLabel, relativeDate } from "../ratingUtils";

describe("ratingUtils", () => {
  it("labels ratings and handles unrated", () => {
    expect(ratingLabel(0)).toBeNull();
    expect(ratingLabel(1)?.defaultValue).toBe("Poor");
    expect(ratingLabel(4.5)?.defaultValue).toBe("Excellent");
    expect(ratingLabel(5)?.defaultValue).toBe("Excellent");
  });

  it("buckets ratings, 5★ first, ignoring junk", () => {
    expect(ratingDistribution([5, 5, 4.6, 3, 1, 0, NaN, 9])).toEqual([4, 0, 1, 0, 1]);
  });

  it("builds initials", () => {
    expect(initialsOf("Ada Lovelace")).toBe("AL");
    expect(initialsOf("  mono ")).toBe("M");
    expect(initialsOf("")).toBe("?");
  });

  it("formats relative dates", () => {
    const now = new Date("2026-10-13T12:00:00Z");
    expect(relativeDate("2026-10-13T08:00:00Z", now)).toBe("Today");
    expect(relativeDate("2026-10-12T08:00:00Z", now)).toBe("Yesterday");
    expect(relativeDate("2026-10-10T08:00:00Z", now)).toBe("3 days ago");
    expect(relativeDate("2026-09-29T08:00:00Z", now)).toBe("2 weeks ago");
    expect(relativeDate(undefined, now)).toBe("");
    expect(relativeDate("nope", now)).toBe("");
  });
});
