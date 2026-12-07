import { busiestTimes, lessonEconomics, outlook, planRank, profileTip } from "../insightsHighlights";

jest.mock("../../../../api/client", () => ({ apiClient: {} }));

const data = (over: Record<string, unknown> = {}): any => ({
  days: 60,
  current: { earningsMinor: 60000, completed: 6, profileViews: 100, bookings: 20 },
  rates: { completionRate: 0.9, repeatStudentRate: null },
  trend: { unit: "week", buckets: [{ label: "a", earningsMinor: 100 }, { label: "b", earningsMinor: 900 }] },
  breakdown: { byWeekday: [1, 4, 0, 2, 2, 2, 2], byHour: Array.from({ length: 24 }, (_, h) => (h === 18 ? 5 : 0)) },
  ...over,
});

describe("insights highlights", () => {
  it("ranks the plans", () => {
    expect(["basic", "standard", "advanced", "full"].map((l) => planRank(l as any))).toEqual([0, 1, 2, 3]);
  });

  it("works out lesson value and monthly pace", () => {
    expect(lessonEconomics(data()).perLessonMinor).toBe(10000);
    expect(outlook(data())).toMatchObject({ monthlyPaceMinor: 30000, best: { label: "b" }, quietestWeekday: 2 });
    expect(busiestTimes(data())?.weekday).toBe(1);
  });

  it("shows nothing rather than zeros without lessons", () => {
    const empty = data({ current: { earningsMinor: 0, completed: 0, profileViews: 0, bookings: 0 }, breakdown: null, trend: null });
    expect(lessonEconomics(empty).perLessonMinor).toBeNull();
    expect(outlook(empty)).toMatchObject({ monthlyPaceMinor: null, best: null, quietestWeekday: null });
    expect(busiestTimes(empty)).toBeNull();
    expect(profileTip(empty)).toBe("get_views");
    expect(profileTip(data())).toBe("keep_hours");
  });
});
