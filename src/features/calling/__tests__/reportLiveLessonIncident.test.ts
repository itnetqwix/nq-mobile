import {
  liveLessonIncidentCorrelation,
  liveLessonIncidentTitle,
} from "../liveLessonIncident";

describe("liveLessonIncidentCorrelation", () => {
  it("does not reuse the session id, so a reconnect cannot hide a later crash", () => {
    const sessionId = "6aa3e5ebf2e27fde9de9d098";
    const a = liveLessonIncidentCorrelation(sessionId, "drop", 1000);
    const b = liveLessonIncidentCorrelation(sessionId, "process_killed", 2000);
    expect(a).not.toBe(sessionId);
    expect(a).not.toBe(b);
    expect(liveLessonIncidentTitle("process_killed")).toMatch(/crashed/i);
    expect(liveLessonIncidentTitle("drop")).toMatch(/dropped/i);
  });
});
