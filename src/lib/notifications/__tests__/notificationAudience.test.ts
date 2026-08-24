import {
  resolveNotificationAudience,
  shouldDeliverNotification,
} from "../notificationAudience";

describe("notificationAudience", () => {
  it("routes extension request to trainers only", () => {
    expect(shouldDeliverNotification("Trainer", { kind: "session_extension_request" })).toBe(
      true
    );
    expect(shouldDeliverNotification("Trainee", { kind: "session_extension_request" })).toBe(
      false
    );
  });

  it("routes trainer online grace to trainers only", () => {
    expect(
      resolveNotificationAudience({
        kind: "trainer_online_grace_warning",
        category: "trainer_availability",
      })
    ).toBe("trainer");
    expect(shouldDeliverNotification("Trainer", { kind: "trainer_online_grace_warning" })).toBe(
      true
    );
    expect(shouldDeliverNotification("Trainee", { kind: "trainer_online_grace_warning" })).toBe(
      false
    );
  });

  it("routes instant lesson requests to trainers only", () => {
    expect(
      resolveNotificationAudience({ kind: "instant_lesson_request", category: "instant_lesson" })
    ).toBe("trainer");
    expect(shouldDeliverNotification("Trainee", { kind: "instant_lesson_request" })).toBe(false);
  });

  it("routes trainer nudges to trainees only", () => {
    expect(shouldDeliverNotification("Trainer", { kind: "trainer_nudge" })).toBe(false);
    expect(shouldDeliverNotification("Trainee", { kind: "trainer_nudge" })).toBe(true);
  });

  it("allows session reminders for both roles", () => {
    expect(shouldDeliverNotification("Trainer", { kind: "session_reminder" })).toBe(true);
    expect(shouldDeliverNotification("Trainee", { kind: "session_reminder" })).toBe(true);
  });

  it("routes join-expired refund copy to trainees only", () => {
    expect(shouldDeliverNotification("Trainee", { kind: "instant_lesson_join_expired" })).toBe(
      true
    );
    expect(shouldDeliverNotification("Trainer", { kind: "instant_lesson_join_expired" })).toBe(
      false
    );
    expect(
      shouldDeliverNotification("Trainer", { kind: "instant_lesson_join_expired_trainer" })
    ).toBe(true);
    expect(
      shouldDeliverNotification("Trainee", { kind: "instant_lesson_join_expired_trainer" })
    ).toBe(false);
  });

  it("routes refund processed to trainees only", () => {
    expect(shouldDeliverNotification("Trainee", { kind: "instant_lesson_refund" })).toBe(true);
    expect(shouldDeliverNotification("Trainer", { kind: "instant_lesson_refund" })).toBe(false);
  });

  it("infers audience from legacy title/body when kind is missing", () => {
    expect(
      shouldDeliverNotification(
        "Trainee",
        {},
        "New Booking Request",
        "Someone booked a session with you."
      )
    ).toBe(false);
    expect(
      shouldDeliverNotification(
        "Trainer",
        {},
        "New Booking Request",
        "Someone booked a session with you."
      )
    ).toBe(true);
    expect(
      shouldDeliverNotification(
        "Trainee",
        {},
        "Session cancelled",
        "A scheduled session was cancelled. No payout will be issued for this booking."
      )
    ).toBe(false);
    expect(
      shouldDeliverNotification(
        "Trainee",
        {},
        "Session cancelled",
        "Your scheduled session was cancelled. If you paid, a refund has been started."
      )
    ).toBe(true);
  });
});
