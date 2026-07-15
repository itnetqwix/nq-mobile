import {
  formatEarlyEndReasonDisplay,
  isValidEarlyEndReason,
  earlyEndReasonsForRole,
} from "../earlyEndReasons";

describe("earlyEndReasons", () => {
  it("filters trainer vs trainee options", () => {
    const trainerCodes = earlyEndReasonsForRole("trainer").map((o) => o.code);
    const traineeCodes = earlyEndReasonsForRole("trainee").map((o) => o.code);
    expect(trainerCodes).toContain("enthusiasm_not_responsive");
    expect(trainerCodes).not.toContain("coach_not_responsive");
    expect(traineeCodes).toContain("coach_not_responsive");
    expect(traineeCodes).not.toContain("enthusiasm_not_responsive");
    expect(trainerCodes).toContain("other");
    expect(traineeCodes).toContain("session_completed_early");
  });

  it("validates other requires text", () => {
    expect(isValidEarlyEndReason({ reasonCode: "other" })).toBe(false);
    expect(
      isValidEarlyEndReason({ reasonCode: "other", reasonText: " Lag " })
    ).toBe(true);
    expect(isValidEarlyEndReason({ reasonCode: "session_completed_early" })).toBe(
      true
    );
  });

  it("formats display", () => {
    expect(
      formatEarlyEndReasonDisplay({ code: "session_completed_early" })
    ).toBe("Session completed early");
    expect(formatEarlyEndReasonDisplay({ code: "other", text: "Busy" })).toBe(
      "Busy"
    );
  });
});
