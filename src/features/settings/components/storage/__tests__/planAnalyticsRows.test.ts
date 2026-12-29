import { FEATURE_ROWS, hasAnalyticsMatrix, planColumnLabel } from "../planAnalyticsRows";

const days = (n: number) => `${n} days`;
const full: any = { id: "gold", label: "Gold", analytics: { historyDays: 180, features: { trend: true, csv: false } } };
const bare: any = { id: "legacy", label: "Legacy" };

describe("plan analytics rows", () => {
  it("reads cells from the catalog plan", () => {
    const row = (id: string) => FEATURE_ROWS.find((r) => r.id === id)!;
    expect(row("history").cell(full, days)).toBe("180 days");
    expect(row("trend").cell(full, days)).toBe(true);
    expect(row("csv").cell(full, days)).toBe(false);
    expect(row("outlook").cell(full, days)).toBe(false);
  });
  it("shows nothing (null) for a plan with no analytics, without throwing", () => {
    for (const r of FEATURE_ROWS) expect(r.cell(bare, days)).toBeNull();
    for (const r of FEATURE_ROWS) expect(r.cell({ id: "x", label: "X", analytics: {} } as any, days)).toBeNull();
  });
  it("uses the catalog label, falling back to the id", () => {
    expect(planColumnLabel({ id: "pro_10gb", label: "Gold" })).toBe("Gold");
    expect(planColumnLabel({ id: "pro_10gb", label: "  " })).toBe("pro_10gb");
    expect(planColumnLabel({ id: "pro_10gb", label: undefined as any })).toBe("pro_10gb");
  });
  it("shows the matrix only for trainers on a server that sends analytics", () => {
    expect(hasAnalyticsMatrix([full, bare], true)).toBe(true);
    expect(hasAnalyticsMatrix([full], false)).toBe(false);
    expect(hasAnalyticsMatrix([bare], true)).toBe(false);
    expect(hasAnalyticsMatrix([], true)).toBe(false);
  });
});
