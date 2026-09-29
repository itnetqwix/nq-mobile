jest.mock("../../../../api/client", () => ({ apiClient: { get: jest.fn() } }));

import { PLAN_LADDER, money, planFor } from "../trainerInsights";

describe("trainerInsights", () => {
  it("maps features and history lengths to the cheapest plan", () => {
    expect(planFor("funnel")).toBe("Plus");
    expect(planFor("breakdown")).toBe("Pro");
    expect(planFor(30)).toBe("Free");
    expect(planFor(90)).toBe("Plus");
    expect(planFor(180)).toBe("Pro");
    expect(planFor(365)).toBe("Max");
  });

  it("ladder day caps match backend INSIGHTS_TIERS", () => {
    expect(PLAN_LADDER.map((p) => p.maxDays)).toEqual([30, 90, 180, 365]);
  });

  it("formats money without trailing .00", () => {
    expect(money(12000)).toBe("$120");
    expect(money(12050)).toBe("$120.50");
  });
});
