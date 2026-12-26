/** Matrix: P4, B8 — instant vs scheduled join windows */
import {
  formatHm12,
  formatSessionWhen,
  canEnterLesson,
  canJoinSession,
  canPromptEarlySessionEnd,
  canRejoinLesson,
  dedupeSessionsById,
  filterSessionsForStatusTab,
  isEarlyEndedWithinBookedWindow,
  isInstantLesson,
  isPendingBooking,
  isSessionConfirmedForJoin,
  isSessionInProgress,
  isWithinBookedLessonWindow,
  lessonEndBlock,
  countOverlappingPendingSessions,
  normalizeSessionStatus,
  shouldShowInDashboardPending,
  shouldShowInDashboardRequests,
} from "../sessionUtils";

describe("sessionUtils", () => {
  const scheduledConfirmed = {
    is_instant: false,
    status: "confirmed",
    booked_date: "2026-06-15",
    session_start_time: "14:00",
    session_end_time: "15:00",
    time_zone: "America/New_York",
  };

  const instantPendingJoin = {
    is_instant: true,
    status: "booked",
    accepted_at: "2026-06-15T12:00:00.000Z",
    join_deadline_at: "2026-06-15T12:05:00.000Z",
    instant_phase: "pending_join",
  };

  it("shows session times in 12-hour format like the website", () => {
    expect(formatHm12("14:00")).toBe("2:00 PM");
    expect(formatHm12("00:05")).toBe("12:05 AM");
    expect(formatHm12("12:00")).toBe("12:00 PM");
    expect(formatHm12("9:30 AM")).toBe("9:30 AM");
    const when = formatSessionWhen({ session_start_time: "15:30", session_end_time: "16:00" });
    expect(when.timeLabel).toBe("3:30 PM – 4:00 PM");
  });

  it("detects instant vs scheduled", () => {
    expect(isInstantLesson({ is_instant: true })).toBe(true);
    expect(isInstantLesson(scheduledConfirmed)).toBe(false);
  });

  it("allows scheduled join 15 min before start", () => {
    const start = new Date("2026-06-15T18:00:00.000Z");
    const session = {
      ...scheduledConfirmed,
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + 3600_000).toISOString(),
      session_start_time: undefined,
      session_end_time: undefined,
    };
    const now = new Date(start.getTime() - 10 * 60_000);
    expect(canJoinSession(session, now)).toBe(true);
  });

  it("blocks instant join after deadline", () => {
    const now = new Date("2026-06-15T12:10:00.000Z");
    expect(canJoinSession(instantPendingJoin, now)).toBe(false);
  });

  it("allows instant join inside deadline", () => {
    const now = new Date("2026-06-15T12:02:00.000Z");
    expect(canJoinSession(instantPendingJoin, now)).toBe(true);
  });

  it("does not mark a first-time instant join as rejoin", () => {
    const now = new Date("2026-06-15T12:02:00.000Z");
    expect(canJoinSession(instantPendingJoin, now)).toBe(true);
    expect(canRejoinLesson(instantPendingJoin, now)).toBe(false);
  });

  it("pending instant awaits accept", () => {
    const pending = {
      is_instant: true,
      status: "booked",
      instant_phase: "pending_accept",
    };
    expect(isPendingBooking(pending)).toBe(true);
    expect(isSessionConfirmedForJoin(pending)).toBe(false);
  });

  it("confirmed scheduled appears in upcoming and confirmed tabs", () => {
    const future = {
      is_instant: false,
      status: "confirmed",
      booked_date: "2026-12-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-12-15T19:00:00.000Z",
      end_time: "2026-12-15T20:00:00.000Z",
    };
    const now = new Date("2026-06-15T12:00:00.000Z");
    expect(filterSessionsForStatusTab([future], "upcoming", now)).toHaveLength(1);
    expect(filterSessionsForStatusTab([future], "confirmed", now)).toHaveLength(1);
  });

  it("instant pending accept stays in upcoming only", () => {
    const pending = {
      is_instant: true,
      status: "booked",
      instant_phase: "pending_accept",
      booked_date: "2026-06-15",
      session_start_time: "12:00",
      session_end_time: "12:30",
    };
    const now = new Date("2026-06-15T12:00:00.000Z");
    expect(filterSessionsForStatusTab([pending], "upcoming", now)).toHaveLength(1);
    expect(filterSessionsForStatusTab([pending], "confirmed", now)).toHaveLength(0);
  });

  it("excludes declined/canceled rows from upcoming and keeps them on cancelled", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const declined = {
      is_instant: false,
      status: "declined",
      booked_date: "2026-06-20",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-20T18:00:00.000Z",
      end_time: "2026-06-20T19:00:00.000Z",
    };
    const canceled = {
      ...declined,
      status: "canceled",
    };
    const instantCancelled = {
      is_instant: true,
      status: "booked",
      instant_phase: "cancelled",
      booked_date: "2026-06-15",
    };
    expect(normalizeSessionStatus("declined")).toBe("cancelled");
    expect(filterSessionsForStatusTab([declined, canceled], "upcoming", now)).toHaveLength(0);
    expect(filterSessionsForStatusTab([declined, canceled], "cancelled", now)).toHaveLength(2);
    expect(filterSessionsForStatusTab([instantCancelled], "upcoming", now)).toHaveLength(0);
    expect(filterSessionsForStatusTab([instantCancelled], "cancelled", now)).toHaveLength(1);
  });

  it("dedupes sessions by id", () => {
    const rows = [{ _id: "a" }, { _id: "a" }, { _id: "b" }];
    expect(dedupeSessionsById(rows)).toHaveLength(2);
  });

  it("treats early-ended instant lesson as not in progress", () => {
    const now = new Date("2026-06-15T12:10:00.000Z");
    const endedEarly = {
      is_instant: true,
      status: "confirmed",
      both_joined_at: "2026-06-15T12:00:00.000Z",
      instant_phase: "completed",
      actual_end_at: "2026-06-15T12:05:00.000Z",
      end_time: "2026-06-15T12:05:00.000Z",
      start_time: "2026-06-15T12:00:00.000Z",
    };
    expect(isSessionInProgress(endedEarly, now)).toBe(false);
    expect(canRejoinLesson(endedEarly, now)).toBe(false);
  });

  it("hides live banner once booked window ends (late-rejoin grace does not count)", () => {
    const during = new Date("2026-06-15T14:30:00.000Z");
    const afterEnd = new Date("2026-06-15T15:05:00.000Z");
    const afterLateGrace = new Date("2026-06-15T15:20:00.000Z");
    const session = {
      is_instant: false,
      status: "confirmed",
      booked_date: "2026-06-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-15T14:00:00.000Z",
      end_time: "2026-06-15T15:00:00.000Z",
      both_joined_at: "2026-06-15T14:01:00.000Z",
    };
    expect(isWithinBookedLessonWindow(session, during)).toBe(true);
    expect(isWithinBookedLessonWindow(session, afterEnd)).toBe(false);
    expect(canRejoinLesson(session, during)).toBe(true);
    // First-join late grace (end+15m) can still allow enter; after that, blocked.
    expect(canEnterLesson(session, afterLateGrace)).toBe(false);
  });

  it("keeps early-ended session on confirmed tab until booked window closes", () => {
    const now = new Date("2026-06-15T14:10:00.000Z");
    const endedScheduled = {
      is_instant: false,
      status: "confirmed",
      booked_date: "2026-06-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-15T14:00:00.000Z",
      end_time: "2026-06-15T14:05:00.000Z",
      actual_end_at: "2026-06-15T14:05:00.000Z",
    };
    expect(isEarlyEndedWithinBookedWindow(endedScheduled, now)).toBe(true);
    expect(filterSessionsForStatusTab([endedScheduled], "confirmed", now)).toHaveLength(1);
    expect(filterSessionsForStatusTab([endedScheduled], "completed", now)).toHaveLength(0);
  });

  it("lists a lesson the server marks completed as soon as it ends early", () => {
    // `status=completed` only returns completed rows, and `status=upcoming` never does,
    // so hiding one here hides it from every tab.
    const justEnded = {
      is_instant: false,
      status: "completed",
      booked_date: "2026-06-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-15T14:00:00.000Z",
      end_time: "2026-06-15T14:05:00.000Z",
      actual_end_at: "2026-06-15T14:05:00.000Z",
    };
    const now = new Date("2026-06-15T14:10:00.000Z");
    expect(isEarlyEndedWithinBookedWindow(justEnded, now)).toBe(true);
    expect(filterSessionsForStatusTab([justEnded], "completed", now)).toHaveLength(1);
  });

  it("moves early-ended session to completed after booked window closes", () => {
    const now = new Date("2026-06-15T16:00:00.000Z");
    const endedScheduled = {
      is_instant: false,
      status: "completed",
      booked_date: "2026-06-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-15T14:00:00.000Z",
      end_time: "2026-06-15T14:05:00.000Z",
      actual_end_at: "2026-06-15T14:05:00.000Z",
    };
    expect(filterSessionsForStatusTab([endedScheduled], "confirmed", now)).toHaveLength(0);
    expect(filterSessionsForStatusTab([endedScheduled], "completed", now)).toHaveLength(1);
  });

  it("prompts early end during active booked window after lesson started", () => {
    const now = new Date("2026-06-15T14:30:00.000Z");
    const live = {
      is_instant: false,
      status: "confirmed",
      booked_date: "2026-06-15",
      session_start_time: "14:00",
      session_end_time: "15:00",
      start_time: "2026-06-15T14:00:00.000Z",
      end_time: "2026-06-15T15:00:00.000Z",
      both_joined_at: "2026-06-15T14:05:00.000Z",
    };
    expect(canPromptEarlySessionEnd(live, true, now)).toBe(true);
    expect(canPromptEarlySessionEnd(live, false, now)).toBe(true);
  });

  it("shows scheduled booked sessions in dashboard pending for trainees and trainers", () => {
    const scheduledPending = {
      is_instant: false,
      status: "booked",
      booked_date: "2026-06-20",
      session_start_time: "14:00",
      session_end_time: "15:00",
      time_zone: "America/New_York",
      start_time: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    };
    expect(isPendingBooking(scheduledPending)).toBe(true);
    expect(shouldShowInDashboardPending(scheduledPending)).toBe(true);
    expect(shouldShowInDashboardRequests(scheduledPending)).toBe(true);
  });

  it("hides past-start scheduled pending from dashboard requests", () => {
    const past = {
      is_instant: false,
      status: "booked",
      start_time: new Date(Date.now() - 60_000).toISOString(),
    };
    expect(isPendingBooking(past)).toBe(true);
    expect(shouldShowInDashboardPending(past)).toBe(false);
    expect(shouldShowInDashboardRequests(past)).toBe(false);
  });

  it("counts overlapping pending siblings for confirm warn (web parity)", () => {
    const a = {
      _id: "a",
      is_instant: false,
      status: "booked",
      start_time: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
      end_time: new Date(Date.now() + 3.5 * 60 * 60 * 1000).toISOString(),
    };
    const b = {
      _id: "b",
      is_instant: false,
      status: "booked",
      start_time: new Date(Date.now() + 3.25 * 60 * 60 * 1000).toISOString(),
      end_time: new Date(Date.now() + 3.75 * 60 * 60 * 1000).toISOString(),
    };
    expect(countOverlappingPendingSessions(a, [a, b])).toBe(1);
    expect(countOverlappingPendingSessions(a, [a])).toBe(0);
  });
});

describe("ending a lesson follows the server's rules", () => {
  const scheduled = {
    is_instant: false,
    status: "confirmed",
    booked_date: "2026-06-15",
    session_start_time: "14:00",
    session_end_time: "15:00",
    start_time: "2026-06-15T14:00:00.000Z",
    end_time: "2026-06-15T15:00:00.000Z",
  };
  const beforeStart = new Date("2026-06-15T13:58:00.000Z");
  const running = new Date("2026-06-15T14:30:00.000Z");

  it("does not offer the end before the start, even when both are in", () => {
    const early = { ...scheduled, both_joined_at: "2026-06-15T13:55:00.000Z" };
    expect(canPromptEarlySessionEnd(early, true, beforeStart)).toBe(false);
    expect(lessonEndBlock(early, true, beforeStart)).toBe("not_started");
  });

  it("does not offer the end unless both sides joined", () => {
    const oneSided = { ...scheduled, first_joined_at: "2026-06-15T14:01:00.000Z" };
    expect(canPromptEarlySessionEnd(oneSided, true, running)).toBe(false);
    expect(canPromptEarlySessionEnd(scheduled, false, running)).toBe(false);
    expect(lessonEndBlock(oneSided, false, running)).toBe("not_both_joined");
    expect(lessonEndBlock(scheduled, true, running)).toBeNull();
  });

  it("has no start check for an instant lesson", () => {
    const instant = {
      ...scheduled,
      is_instant: true,
      accepted_at: "2026-06-15T13:55:00.000Z",
      both_joined_at: "2026-06-15T13:57:00.000Z",
    };
    expect(canPromptEarlySessionEnd(instant, true, beforeStart)).toBe(true);
    expect(lessonEndBlock(instant, true, beforeStart)).toBeNull();
  });

  it("still lets a lesson that already ended be acknowledged", () => {
    const ended = {
      ...scheduled,
      first_joined_at: "2026-06-15T14:01:00.000Z",
      actual_end_at: "2026-06-15T14:20:00.000Z",
    };
    expect(canPromptEarlySessionEnd(ended, true, running)).toBe(true);
  });
});
