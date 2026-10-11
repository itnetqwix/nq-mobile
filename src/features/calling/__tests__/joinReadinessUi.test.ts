import { isTerminalJoinCode } from "../joinReadinessUi";

describe("isTerminalJoinCode", () => {
  it("routes ended and expired sessions to the unavailable state", () => {
    expect(isTerminalJoinCode("session_ended")).toBe(true);
    expect(isTerminalJoinCode("join_expired")).toBe(true);
    expect(isTerminalJoinCode("cancelled")).toBe(true);
  });

  it("keeps retryable readiness states out of the terminal state", () => {
    expect(isTerminalJoinCode("too_early")).toBe(false);
    expect(isTerminalJoinCode("not_confirmed")).toBe(false);
    expect(isTerminalJoinCode(null)).toBe(false);
  });
});
