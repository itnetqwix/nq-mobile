import { QueryClient } from "@tanstack/react-query";
import { planSignature, watchPlanChanges } from "../planChangeSync";
import { shouldRefresh, cameToForeground } from "../useRefreshOnFocusAndForeground";

jest.mock("@react-navigation/native", () => ({ useFocusEffect: jest.fn(), useNavigation: jest.fn() }));
jest.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: jest.fn() } }));

const info = (planId: string, extra: Record<string, unknown> = {}) => ({ planId, entitlements: { analyticsLevel: "basic" }, ...extra });

describe("planSignature", () => {
  it("ignores missing info and tracks plan, level and scheduled change", () => {
    expect(planSignature(null)).toBeNull();
    expect(planSignature({} as any)).toBeNull();
    expect(planSignature(info("free"))).not.toBe(planSignature(info("pro")));
    expect(planSignature(info("pro"))).not.toBe(planSignature(info("pro", { scheduledChange: { plan: "free" } })));
    expect(planSignature(info("pro"))).toBe(planSignature(info("pro", { usedBytes: 5 })));
  });
});

describe("watchPlanChanges", () => {
  it("refetches insights and earnings only when the plan changes", () => {
    const client = new QueryClient();
    const spy = jest.spyOn(client, "invalidateQueries").mockResolvedValue(undefined as never);
    const stop = watchPlanChanges(client);
    client.setQueryData(["storage", "info"], info("free"));
    expect(spy).not.toHaveBeenCalled();
    client.setQueryData(["storage", "info"], info("free"));
    expect(spy).not.toHaveBeenCalled();
    client.setQueryData(["storage", "info"], info("pro", { entitlements: { analyticsLevel: "advanced" } }));
    expect(spy.mock.calls.map((c) => (c[0] as any).queryKey)).toEqual([["trainer", "insights"], ["wallet", "trainerEarningsSeries"]]);
    stop();
  });
  it("ignores other queries", () => {
    const client = new QueryClient();
    const spy = jest.spyOn(client, "invalidateQueries").mockResolvedValue(undefined as never);
    watchPlanChanges(client);
    client.setQueryData(["other"], info("free"));
    client.setQueryData(["other"], info("pro"));
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("refresh throttle", () => {
  it("allows a refresh every 30 s and survives a clock jump back", () => {
    expect(shouldRefresh(10_000, 0)).toBe(false);
    expect(shouldRefresh(30_000, 0)).toBe(true);
    expect(shouldRefresh(1_000, 5_000)).toBe(true);
    expect(shouldRefresh(1_000, NaN)).toBe(true);
    expect(shouldRefresh(40_000, 10_000, 60_000)).toBe(false);
  });
  it("sees a return from the background only", () => {
    expect(cameToForeground("background", "active")).toBe(true);
    expect(cameToForeground("inactive", "active")).toBe(true);
    expect(cameToForeground("active", "inactive")).toBe(false);
    expect(cameToForeground("active", "active")).toBe(false);
  });
});
