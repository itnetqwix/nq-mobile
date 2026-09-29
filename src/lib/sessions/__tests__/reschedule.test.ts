import { getPendingRescheduleRequest, sessionDurationMinutes } from "../reschedule";

describe("reschedule helpers", () => {
  it("derives booked duration, wrapping past midnight", () => {
    expect(sessionDurationMinutes({ session_start_time: "10:00", session_end_time: "10:45" })).toBe(45);
    expect(sessionDurationMinutes({ session_start_time: "23:30", session_end_time: "00:30" })).toBe(60);
    expect(sessionDurationMinutes({ duration: 30 })).toBe(30);
    expect(sessionDurationMinutes({})).toBeNull();
  });

  it("only surfaces pending requests", () => {
    const request = { status: "pending", start_time: "2026-10-01T10:00:00Z" };
    expect(getPendingRescheduleRequest({ reschedule: { request } })).toBe(request);
    expect(getPendingRescheduleRequest({ reschedule: { request: { ...request, status: "expired" } } })).toBeNull();
    expect(getPendingRescheduleRequest(null)).toBeNull();
  });
});
