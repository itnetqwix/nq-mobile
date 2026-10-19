jest.mock("../../../../api/client", () => ({ apiClient: { get: jest.fn() } }));

import { PLAN_LADDER, deltaKind, hourLabel, isEmptyWindow, money, moneyCompact, planFor, relChange } from "../trainerInsights";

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

  it("classifies deltas, keeping 'no change' distinct from 'no data'", () => {
    expect(deltaKind(0.12)).toBe("up");
    expect(deltaKind(-0.3)).toBe("down");
    expect(deltaKind(0)).toBe("flat");
    expect(deltaKind(0.001)).toBe("flat");
    expect(deltaKind(null)).toBe("none");
    expect(deltaKind(NaN)).toBe("none");
  });

  it("computes relative change against an empty previous window", () => {
    expect(relChange(0, 0)).toBe(0);
    expect(relChange(5, 0)).toBeNull();
    expect(relChange(15, 10)).toBeCloseTo(0.5);
    expect(relChange(5, 10)).toBeCloseTo(-0.5);
  });

  it("abbreviates money for chart labels", () => {
    expect(moneyCompact(95000)).toBe("$950");
    expect(moneyCompact(120000)).toBe("$1.2k");
    expect(moneyCompact(1500000)).toBe("$15k");
  });

  it("labels hours without throwing", () => {
    expect(typeof hourLabel(15)).toBe("string");
    expect(hourLabel(15).length).toBeGreaterThan(0);
  });

  it("detects a window with no activity", () => {
    const zero = { profileViews: 0, checkoutStarts: 0, bookings: 0, completed: 0, cancelled: 0, earningsMinor: 0, ratingCount: 0 };
    expect(isEmptyWindow(zero)).toBe(true);
    expect(isEmptyWindow({ ...zero, profileViews: 1 })).toBe(false);
  });
});
