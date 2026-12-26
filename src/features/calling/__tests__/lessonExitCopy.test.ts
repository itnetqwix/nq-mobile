import {
  departureEndLabel,
  departureModalBody,
  departureModalTitle,
  departureReasonLine,
  departureStayHint,
  departureStayLabel,
  initiatorWaitingBody,
  leaveLessonConfirmBody,
  leaveLessonConfirmPrimary,
  leaveLessonConfirmTitle,
  leaveLessonHangupLabel,
  partnerChoseStayToastBody,
  partnerStayedBody,
  stayedActiveToastBody,
} from "../lessonExitCopy";

describe("lessonExitCopy", () => {
  it("keeps the trainer action compact while preserving trainee copy", () => {
    expect(leaveLessonHangupLabel(false)).toBe("Leave lesson");
    expect(leaveLessonHangupLabel(true)).toBe("Leave");
    expect(leaveLessonConfirmTitle()).toBe("Leave lesson?");
    expect(leaveLessonConfirmPrimary()).toBe("Leave");
  });

  // The API holds the clock for a deliberate leave by either role, and Stay does not restart it.
  it.each([
    ["confirm, Expert", leaveLessonConfirmBody(true)],
    ["confirm, Enthusiast", leaveLessonConfirmBody(false)],
    ["stay hint, Expert left", departureStayHint("trainer")],
    ["stay hint, Enthusiast left", departureStayHint("trainee")],
    ["waiting, Expert left", initiatorWaitingBody(true)],
    ["waiting, Enthusiast left", initiatorWaitingBody(false)],
    ["partner stayed, Expert left", partnerStayedBody(true)],
    ["partner stayed, Enthusiast left", partnerStayedBody(false)],
    ["stayed toast, Expert stayed", stayedActiveToastBody(true)],
    ["stayed toast, Enthusiast stayed", stayedActiveToastBody(false)],
    ["leaver toast, Expert", partnerChoseStayToastBody(true)],
    ["leaver toast, Enthusiast", partnerChoseStayToastBody(false)],
  ])("says the timer is paused: %s", (_, copy) => {
    expect(copy).toMatch(/timer (is |stays )?pause[sd]/i);
    expect(copy).not.toMatch(/keeps? counting/i);
  });

  it("names who left and shows only reasons safe for the partner", () => {
    const larry = { departedDisplayName: "Larry Greenleaf", departedRole: "trainer" as const, isTrainer: false };
    expect(departureModalTitle(larry)).toBe("Larry left the lesson");
    expect(departureModalBody(larry)).toContain("Larry Greenleaf (your");
    expect(
      departureModalTitle({ departedDisplayName: "Partner", departedRole: "trainee", isTrainer: true })
    ).toMatch(/^Your .+ left the lesson$/);
    expect(departureReasonLine("technical_issue")).toMatch(/technical issue/);
    expect(departureReasonLine("other", "Kid woke up")).toContain("Kid woke up");
    expect(departureReasonLine("other", "  ")).toBeNull();
    expect(departureReasonLine("coach_not_responsive")).toBeNull();
    expect(departureReasonLine(null)).toBeNull();
  });

  it("uses End lesson for mutual finish", () => {
    expect(departureEndLabel()).toBe("End lesson");
    expect(departureStayLabel()).toBe("Stay in lesson");
  });
});
