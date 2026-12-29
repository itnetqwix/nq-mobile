jest.mock("../../../../api/client", () => ({ apiClient: { get: jest.fn() } }));

import {
  bandGrid,
  barPct,
  deltaKind,
  finiteOr0,
  hourLabel,
  isEmptyWindow,
  money,
  moneyCompact,
  pct,
  relChange,
  replyTime,
} from "../trainerInsights";

describe("trainerInsights", () => {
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

  it("never prints NaN or Infinity as money", () => {
    expect(money(NaN)).toBe("$0");
    expect(money(Infinity)).toBe("$0");
    expect(money(undefined as unknown as number)).toBe("$0");
    expect(moneyCompact(NaN)).toBe("$0");
    expect(moneyCompact(-Infinity)).toBe("$0");
  });

  it("formats net-negative earnings (refunds) with a sign", () => {
    expect(money(-4000)).toBe("-$40");
    expect(money(-4050)).toBe("-$40.50");
    expect(money(-123456)).toBe("-$1,234.56");
    expect(money(-4000, "AED")).toBe("-AED 40");
    expect(moneyCompact(-4000)).toBe("-$40");
    expect(moneyCompact(-150000)).toBe("-$1.5k");
    expect(moneyCompact(-20)).toBe("$0");
    expect(money(0)).toBe("$0");
  });

  it("clamps shares to 0-100% and shows a dash for missing values", () => {
    expect(pct(0.256)).toBe("26%");
    expect(pct(1.4)).toBe("100%");
    expect(pct(-0.2)).toBe("0%");
    expect(pct(null)).toBe("—");
    expect(pct(undefined)).toBe("—");
    expect(pct(NaN)).toBe("—");
    expect(pct(Infinity)).toBe("—");
  });

  it("sizes bars safely", () => {
    expect(barPct(50, 100)).toBe(50);
    expect(barPct(1, 1000)).toBe(4);
    expect(barPct(-5, 100)).toBe(0);
    expect(barPct(NaN, 100)).toBe(0);
    expect(barPct(5, 0)).toBe(0);
    expect(barPct(500, 100)).toBe(100);
    expect(finiteOr0("7")).toBe(0);
    expect(finiteOr0(7)).toBe(7);
  });

  it("treats a window of zeros, nulls or NaN as empty", () => {
    const zero = { profileViews: 0, checkoutStarts: 0, bookings: 0, completed: 0, cancelled: 0, earningsMinor: 0, ratingCount: 0 };
    expect(isEmptyWindow({ ...zero, bookings: NaN })).toBe(true);
    expect(isEmptyWindow({ ...zero, earningsMinor: -500 })).toBe(false);
  });

  it("builds the time grid without NaN and without a missing hour row", () => {
    expect(bandGrid([[], [1, NaN, -2]])).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 1],
    ]);
    expect(bandGrid(undefined as unknown as number[][])).toEqual([]);
    const row = Array.from({ length: 24 }, (_, h) => (h === 9 ? 3 : h === 18 ? 2 : 0));
    expect(bandGrid([row])).toEqual([[3, 0, 2, 0]]);
  });

  it("reads reply time sensibly", () => {
    expect(replyTime(null)).toBe("—");
    expect(replyTime(NaN)).toBe("—");
    expect(replyTime(-3)).toBe("—");
    expect(replyTime(0)).toBe("1 min");
    expect(replyTime(90)).toBe("2 h");
  });
});
