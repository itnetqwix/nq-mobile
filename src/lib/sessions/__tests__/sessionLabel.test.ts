/** The API sends lesson times as ISO instants; lists printed them as "2026-12-26T15:02:00.000Z". */
import { readFileSync } from "fs";
import path from "path";
import { formatSessionLabel, sessionPeer } from "../sessionUtils";

const session = {
  booked_date: "2026-12-26T00:00:00.000Z",
  start_time: "2026-12-26T15:02:00.000Z",
  end_time: "2026-12-26T15:32:00.000Z",
};

it("shows the lesson times as clock times, never as raw instants", () => {
  const label = formatSessionLabel(session);
  expect(label).not.toContain("T15:");
  expect(label).not.toContain(".000Z");
  expect(label).toMatch(/2026 · \d{1,2}:\d{2} [AP]M – \d{1,2}:\d{2} [AP]M$/);
});

it("marks an instant lesson and copes with no times", () => {
  expect(formatSessionLabel({ booked_date: session.booked_date, is_instant: true })).toMatch(/2026 · Instant lesson$/);
  expect(formatSessionLabel(null)).toBe("Session");
});

it.each(["ReportIssueScreen.tsx", "MeetingRoomScreen.tsx"])("%s does not print the raw fields", (file) => {
  const source = readFileSync(path.join(__dirname, "../../../features/dashboard/screens", file), "utf8");
  expect(source).not.toMatch(/[{$]\{?session\??\.(start|end)_time\}/);
});

it("names the other person from the populated profile, not the bare id", () => {
  const row = { trainer_id: "abc123", trainer_info: { fullname: "Casey Expert" }, trainee_id: "def456" };
  expect(sessionPeer(row, false)?.fullname).toBe("Casey Expert");
  expect(sessionPeer({ trainee_id: { fullname: "Erin" } }, true)?.fullname).toBe("Erin");
});

it("does not call local lesson times UTC", () => {
  const card = readFileSync(path.join(__dirname, "../../../features/support/SessionTimelineCard.tsx"), "utf8");
  expect(card).not.toContain("(UTC)");
});
