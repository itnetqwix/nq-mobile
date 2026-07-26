jest.mock("../../../navigation/navigationRef", () => ({
  navigationRef: { isReady: () => false, navigate: jest.fn() },
}));

import { buildNotificationRoute } from "../notificationRouting";

describe("buildNotificationRoute cancelled/expired kinds", () => {
  const expiredKinds = [
    "scheduled_unconfirmed_expired",
    "scheduled_overlap_superseded",
    "instant_lesson_accept_expired",
    "instant_lesson_join_expired",
    "scheduled_cancelled",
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
});
