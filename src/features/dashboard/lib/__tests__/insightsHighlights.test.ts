import { busiestTimes, lessonEconomics, outlook, outlookIsEmpty, planRank, profileTip } from "../insightsHighlights";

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

  it("never produces NaN or Infinity from bad server numbers", () => {
    const bad = data({
      days: NaN,
      current: { earningsMinor: NaN, completed: NaN, profileViews: NaN, bookings: Infinity },
      rates: { completionRate: NaN, repeatStudentRate: 7 },
      trend: { unit: "week", buckets: [{ label: "a", earningsMinor: NaN }] },
      breakdown: { byWeekday: [NaN, 1, 2], byHour: [NaN] },
    });
    expect(lessonEconomics(bad)).toEqual({ perLessonMinor: null, completionRate: null, repeatRate: 1 });
    const o = outlook(bad);
    expect(o.monthlyPaceMinor).toBeNull();
    expect(o.best).toBeNull();
    expect(profileTip(bad)).toBe("get_views");
    expect(busiestTimes(bad)?.weekday).toBe(2);
  });

  it("treats net-negative earnings (refunds) as no lesson value and no pace", () => {
    const neg = data({ earnings: { netMinor: -5000 }, current: { earningsMinor: -5000, completed: 2, profileViews: 50, bookings: 5 } });
    expect(lessonEconomics(neg).perLessonMinor).toBeNull();
    expect(outlook(neg).monthlyPaceMinor).toBeNull();
    expect(outlookIsEmpty(outlook(data({ trend: null, breakdown: null, current: { earningsMinor: 0, completed: 0 } })))).toBe(true);
    expect(outlookIsEmpty(outlook(data()))).toBe(false);
  });

  it("handles zero completed lessons, empty breakdown arrays and out-of-range weekdays", () => {
    expect(lessonEconomics(data({ current: { earningsMinor: 9000, completed: 0 } })).perLessonMinor).toBeNull();
    expect(lessonEconomics(data({ current: { earningsMinor: 0, completed: 3 }, earnings: undefined })).perLessonMinor).toBe(0);
    expect(busiestTimes(data({ breakdown: { byWeekday: [], byHour: [] } }))).toBeNull();
    expect(busiestTimes(data({ breakdown: { byWeekday: [0, 0, 0, 0, 0, 0, 0, 9], byHour: [] } }))).toBeNull();
    expect(outlook(data({ days: -3 })).monthlyPaceMinor).toBeNull();
    expect(outlook(data({ trend: { unit: "month", buckets: [] } })).best).toBeNull();
  });
});
