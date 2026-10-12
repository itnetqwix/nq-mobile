import {
  formatReportDate,
  hasSessionRecording,
  isPdfPlanItem,
  isRecentlyUpdated,
  recordingDurationLabel,
} from "../gamePlanItems";

describe("gamePlanItems helpers", () => {
  it("formatReportDate falls back when the year is missing", () => {
    expect(formatReportDate(null, "Reports")).toBe("Reports");
    expect(formatReportDate({ month: 3 }, "Reports")).toBe("Reports");
  });

  it("formatReportDate formats a full date", () => {
    expect(formatReportDate({ year: 2026, month: 10, day: 11 }, "x")).toMatch(/2026/);
  });

  it("isPdfPlanItem is true for a report or a PDF in flight", () => {
    expect(isPdfPlanItem({ session: { report: "r1" } })).toBe(true);
    expect(isPdfPlanItem({ session: { game_plan_pdf_status: "pending" } })).toBe(true);
    expect(isPdfPlanItem({ session: { game_plan_pdf_status: "idle" } })).toBe(false);
    expect(isPdfPlanItem({})).toBe(false);
  });

  it("hasSessionRecording accepts the legacy shared URL when there are no takes", () => {
    expect(hasSessionRecording({ session: { sessionRecordingUrl: "https://x/y.mp4" } })).toBe(true);
    expect(hasSessionRecording({})).toBe(false);
  });

  it("recordingDurationLabel prefers the take, then lesson plus extensions", () => {
    expect(recordingDurationLabel(undefined, { duration_seconds: 125 } as never)).toBe("2 min");
    expect(recordingDurationLabel({ duration_minutes: 30, total_extended_minutes: 15 })).toBe("45 min");
    expect(recordingDurationLabel({})).toBeNull();
  });

  it("isRecentlyUpdated is true within 48 hours only", () => {
    expect(isRecentlyUpdated(new Date().toISOString())).toBe(true);
    expect(isRecentlyUpdated(new Date(Date.now() - 72 * 3600_000).toISOString())).toBe(false);
    expect(isRecentlyUpdated("not a date")).toBe(false);
  });
});
