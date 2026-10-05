import {
  departureEndLabel,
  departureModalBody,
  departureModalTitle,
  departureReasonLine,
  departureStayHint,
  departureStayLabel,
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

  it("explains timer policy in confirm + stay hints", () => {
    expect(leaveLessonConfirmBody(true)).toMatch(/timer pauses/i);
    expect(leaveLessonConfirmBody(false)).toMatch(/keeps counting/i);
    expect(departureStayHint("trainer")).toMatch(/paused/i);
    expect(departureStayHint("trainee")).toMatch(/keeps counting/i);
    expect(partnerStayedBody(true)).toMatch(/paused/i);
    expect(partnerStayedBody(false)).toMatch(/keeps counting/i);
    expect(stayedActiveToastBody(true)).toMatch(/keeps counting/i);
    expect(stayedActiveToastBody(false)).toMatch(/paused/i);
    expect(partnerChoseStayToastBody(true)).toMatch(/paused/i);
    expect(partnerChoseStayToastBody(false)).toMatch(/keeps counting/i);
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
