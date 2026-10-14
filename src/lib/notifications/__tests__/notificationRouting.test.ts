jest.mock("../../../navigation/navigationRef", () => ({
  navigationRef: { isReady: () => false, navigate: jest.fn() },
  navigateToBookTrainer: jest.fn(),
}));

import { buildNotificationRoute } from "../notificationRouting";

describe("buildNotificationRoute cancelled/expired kinds", () => {
  const expiredKinds = [
    "scheduled_unconfirmed_expired",
    "scheduled_overlap_superseded",
    "instant_lesson_accept_expired",
    "instant_lesson_join_expired",
    "scheduled_cancelled",
    "scheduled_late_cancel_trainee",
    "reschedule_requested_trainer",
    "reschedule_accepted_trainee",
  ] as const;

  it.each(expiredKinds)("%s opens upcoming-sessions, not Meeting", (kind) => {
    const route = buildNotificationRoute({
      title: "Session cancelled",
      data: { kind, bookingId: "sess-1" },
    });
    expect(route).toEqual({
      kind: "feature",
      featureId: "upcoming-sessions",
    });
  });

  it("instant_lesson_accepted still opens Meeting", () => {
    const route = buildNotificationRoute({
      title: "Accepted",
      data: { kind: "instant_lesson_accepted", lessonId: "sess-2" },
    });
    expect(route).toEqual({ kind: "meeting", lessonId: "sess-2" });
  });

  it.each(["abandoned_checkout", "waitlist_slot_open"])("%s opens the coach", (kind) => {
    const route = buildNotificationRoute({
      title: "Book your session",
      data: { kind, trainerId: "t-1" },
    });
    expect(route).toEqual({ kind: "trainer", trainerId: "t-1" });
  });

  it("session_recording_ready opens Session recordings, not upcoming-sessions", () => {
    const route = buildNotificationRoute({
      title: "Recording ready",
      data: {
        kind: "session_recording_ready",
        sessionId: "sess-rec-1",
        path: "/dashboard/session-recordings",
      },
    });
    expect(route).toEqual({ kind: "shell", surfaceId: "sessionRecordings" });
  });
});
