import {
  departureEndLabel,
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
  it("labels hangup as Leave lesson for both roles", () => {
    expect(leaveLessonHangupLabel(false)).toBe("Leave lesson");
    expect(leaveLessonHangupLabel(true)).toBe("Leave lesson");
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

  it("uses End lesson for mutual finish", () => {
    expect(departureEndLabel()).toBe("End lesson");
    expect(departureStayLabel()).toBe("Stay in lesson");
  });
});
