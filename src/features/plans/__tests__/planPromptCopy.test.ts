import { formatPlanDate, promptUnchanged, whenText } from "../planPromptCopy";

const t = (key: string, o?: Record<string, unknown>) => `${key}${o ? `|${JSON.stringify(o)}` : ""}`;

describe("whenText (renders the server phrase, never recomputes from daysLeft)", () => {
  it("maps the known phrases to translated copy", () => {
    expect(whenText("today", "1 Jan", t)).toBe("plans.continue.when.today");
    expect(whenText("tomorrow", "1 Jan", t)).toBe("plans.continue.when.tomorrow");
    expect(whenText("soon", "1 Jan", t)).toBe("plans.continue.when.soon");
    expect(whenText("in 5 days", "1 Jan", t)).toBe('plans.continue.when.inDays|{"days":5}');
  });
  it("keeps an unknown phrase as the server wrote it", () => {
    expect(whenText("in about a week", "1 Jan", t)).toBe("in about a week");
  });
  it("falls back to the date when an older server sends no phrase", () => {
    expect(whenText(undefined, "1 Jan", t)).toBe('plans.continue.when.onDate|{"date":"1 Jan"}');
    expect(whenText("", "1 Jan", t)).toBe('plans.continue.when.onDate|{"date":"1 Jan"}');
  });
  it("says soon when there is neither phrase nor date", () => {
    expect(whenText(undefined, "", t)).toBe("plans.continue.when.soon");
  });
});

describe("formatPlanDate", () => {
  it("formats the UTC calendar day, whatever the device time zone", () => {
    const out = formatPlanDate("2026-12-31T23:30:00.000Z", "en-US");
    expect(out).toContain("31");
    expect(out).toContain("2026");
  });
  it("is empty for missing or invalid input", () => {
    expect(formatPlanDate(null)).toBe("");
    expect(formatPlanDate("nope")).toBe("");
  });
});

describe("promptUnchanged (is the web payment visible yet?)", () => {
  const base = { kind: "ending" as const, periodKey: "ending:1" };
  it("is unchanged when kind and period key match", () => {
    expect(promptUnchanged(base, { ...base })).toBe(true);
  });
  it("changed when the prompt is gone (renewed)", () => {
    expect(promptUnchanged(base, null)).toBe(false);
    expect(promptUnchanged(base, undefined)).toBe(false);
  });
  it("changed when kind or period moved on", () => {
    expect(promptUnchanged(base, { kind: "renews_soon" as const, periodKey: "ending:1" })).toBe(false);
    expect(promptUnchanged(base, { kind: "ending" as const, periodKey: "ending:2" })).toBe(false);
  });
});
