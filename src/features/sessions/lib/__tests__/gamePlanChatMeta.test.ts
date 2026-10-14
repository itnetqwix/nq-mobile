import { isGamePlanMeta } from "../gamePlanChatMeta";

describe("isGamePlanMeta", () => {
  it("accepts the server game plan card payload", () => {
    expect(isGamePlanMeta({ kind: "game_plan", sessionId: "abc123", title: "Plan" })).toBe(true);
  });

  it("rejects other kinds, missing session ids and non-objects", () => {
    expect(isGamePlanMeta({ kind: "other", sessionId: "abc" })).toBe(false);
    expect(isGamePlanMeta({ kind: "game_plan" })).toBe(false);
    expect(isGamePlanMeta({ kind: "game_plan", sessionId: "" })).toBe(false);
    expect(isGamePlanMeta(null)).toBe(false);
    expect(isGamePlanMeta("game_plan")).toBe(false);
  });
});
