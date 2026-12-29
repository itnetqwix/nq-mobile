/**
 * Insights and the earnings card on a store build (no in-app purchase): Android offers the signed-in
 * web page, iOS gets the facts only, with no website, link, price or call to buy (Apple 3.1.1).
 */
import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";

const mockPlatform = { OS: "ios" };
const mockLang = { code: "en" };
const mockOpenURL = jest.fn((_url: string) => Promise.resolve());
const mockAlert = jest.fn();
let mockAppStateListener: ((s: string) => void) | null = null;
jest.mock("react-native", () =>
  require("../../auth/__tests__/support/rn").reactNative({
    Platform: mockPlatform,
    Linking: { openURL: (url: string) => mockOpenURL(url) },
    Alert: { alert: (...a: unknown[]) => mockAlert(...a) },
    AppState: {
      currentState: "active",
      addEventListener: (_: string, cb: (s: string) => void) => {
        mockAppStateListener = cb;
        return { remove: () => undefined };
      },
    },
  })
);
jest.mock("@/i18n/useAppTranslation", () => {
  const t = (key: string, vars: Record<string, unknown> = {}) => {
    const hit = key.split(".").reduce((n: any, k) => n?.[k], require(`../../../i18n/locales/${mockLang.code}.json`));
    const text = typeof hit === "string" ? hit : String(vars.defaultValue ?? key);
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_: string, k: string) => String(vars[k] ?? ""));
  };
  return { useAppTranslation: () => ({ t, i18n: { language: mockLang.code === "en" ? "en-US" : mockLang.code } }) };
}, { virtual: true });
const mockUi = () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return Object.fromEntries(
    ["Banner", "Button", "Chip", "EmptyState", "Header", "HelpBubble", "Icon", "ScreenContainer", "SegmentedControl", "Skeleton", "StaggerIn"].map(
      (n) => [n, host(n)]
    )
  );
};
jest.mock("../../../components/ui", () => mockUi());
jest.mock("@/components/ui", () => mockUi(), { virtual: true });
jest.mock("../../../components/ui/Icon", () => mockUi());
jest.mock("../../../components/ui/HelpBubble", () => mockUi());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: {}, Easing: {} }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../../lib/haptics", () => ({ haptics: { error: jest.fn(), tap: jest.fn(), select: jest.fn() } }));
jest.mock("../../../lib/ui/notify", () => ({ notify: { info: jest.fn() } }));
jest.mock("../../../lib/intl", () => ({ useCurrencyFormatter: () => (v: number) => `$${v}` }));
jest.mock("../../../lib/useRefreshOnFocusAndForeground", () => ({ useRefreshOnFocusAndForeground: jest.fn() }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock("../../../navigation/openShellSurface", () => ({ openHomeStackScreen: jest.fn(), openShellSurface: jest.fn() }));
jest.mock("../../auth/context/AuthContext", () => ({ useAuthStore: () => ({ accountType: "Trainer" }) }));
jest.mock("../../wallet/walletApi", () => ({}));
jest.mock("../../dashboard/api/trainerNotesApi", () => ({}));
jest.mock("../../home/api/homeApi", () => ({ fetchStorageInfo: jest.fn() }));
for (const m of ["ActionList", "Charts", "GetBookedCard", "EarningsCard", "PersonRow", "StatTiles", "RangeBar"]) {
  jest.doMock(`../../dashboard/insights/${m}`, () => {
    const { host } = require("../../auth/__tests__/support/rn");
    return new Proxy({}, { get: (_, n) => (n === "__esModule" ? true : host(String(n))) });
  });
}
const mockPost = jest.fn();
jest.mock("../../../api/client", () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a) } }));

const mockCache: Record<string, unknown> = {};
jest.mock("@tanstack/react-query", () => ({
  keepPreviousData: undefined,
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: mockCache[queryKey[0]], isSuccess: true, isError: false, refetch: jest.fn() }),
  useQueryClient: () => ({
    invalidateQueries: () => Promise.resolve(),
    getQueryData: (k: string[]) => mockCache[k[0]],
    setQueryData: jest.fn(),
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { queryKeys } = require("../../../lib/queryKeys");
const { TrainerInsightsScreen } = require("../../dashboard/screens/TrainerInsightsScreen");
const { EarningsTrendsCard } = require("../../wallet/components/EarningsTrendsCard");

const plan = (id: string, label: string, historyDays: number, earningsSeries: boolean) => ({
  id,
  label,
  analytics: { historyDays, features: { earningsSeries } },
});
const storage = {
  planId: "free",
  planLabel: "Free",
  lapsedPlan: "pro_10gb",
  plans: [plan("free", "Free", 30, false), plan("pro_10gb", "Pro", 365, true)],
};
const zero = { profileViews: 4, checkoutStarts: 0, bookings: 1, completed: 1, cancelled: 0, earningsMinor: 100, avgRating: null, ratingCount: 0, students: 1 };
const insights = {
  days: 30,
  currency: "USD",
  plan: {
    analyticsLevel: "basic", maxDays: 30, funnel: false, trend: false, breakdown: false, ranges: [7, 30],
    planLabel: "Free", planId: "free", nextPlan: { label: "Pro", planId: "pro_10gb" },
    lockedFeatures: ["trend", "funnel", "breakdown"].map((key) => ({ key, requiredPlan: "Pro", requiredPlanId: "pro_10gb" })),
    change: { kind: "ended", on: "2027-01-02T12:00:00.000Z", fromPlanId: "pro_10gb", fromLabel: "Pro" },
  },
  current: zero,
  previous: zero,
  rates: {},
  change: { profileViews: null, bookings: null, earningsMinor: null },
  trend: null,
  breakdown: null,
};

let tree: ReactTestRenderer | null = null;
const named = (root: ReactTestInstance, name: string) => root.findAll((n) => (n.type as unknown) === name);
const labels = () => named(tree!.root, "Button").map((b) => b.props.label);
/** Everything a person can read or hear: text children plus text-carrying props. */
function copyOnScreen(): string {
  const out: string[] = [];
  for (const n of tree!.root.findAll((x) => typeof x.type === "string")) {
    for (const c of n.children) if (typeof c === "string") out.push(c);
    for (const p of ["title", "description", "label", "actionLabel", "accessibilityLabel"]) {
      if (typeof n.props[p] === "string") out.push(n.props[p]);
    }
    if (n.props.action?.label) out.push(n.props.action.label);
  }
  return out.join("\n");
}
const render = (C: React.ComponentType) => act(() => void (tree = create(React.createElement(C))));
const tapLockedRange = () => act(() => named(tree!.root, "RangeBar")[0].props.onChange(365));
const press = (label: string) =>
  act(async () => {
    await named(tree!.root, "Button").find((b) => b.props.label === label)!.props.onPress();
  });

beforeEach(() => {
  mockLang.code = "en";
  delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
  delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
  jest.clearAllMocks();
  mockPost.mockResolvedValue({ data: { data: { url: "https://web.test/one-time" } } });
  mockCache[queryKeys.storage.info[0]] = storage;
  mockCache[queryKeys.trainer.insights[0]] = insights;
});
afterEach(() => act(() => tree?.unmount()));

const STEERING = /website|web ?site|netqwix\.com|https?:|renew|\bbuy\b|upgrade|see plans|view locker plans|choose a plan/i;

describe("iOS: information only", () => {
  beforeEach(() => void (mockPlatform.OS = "ios"));

  it("Insights: ended notice, locked sections and a locked range", () => {
    render(TrainerInsightsScreen);
    tapLockedRange();
    const copy = copyOnScreen();
    expect(copy).toContain("Your Pro plan ended on January 2, 2027. Your insights now match your current plan.");
    expect(copy).toContain("12 months of history is part of Pro");
    expect(copy).toContain("More with a bigger plan");
    expect(copy).not.toMatch(STEERING);
    expect(labels()).toEqual([]);
    expect(named(tree!.root, "Banner").every((b) => !b.props.action)).toBe(true);
  });

  it("earnings card", () => {
    render(EarningsTrendsCard);
    const copy = copyOnScreen();
    expect(copy).toContain("Earnings trends unlock on Pro and above.");
    expect(copy).not.toMatch(STEERING);
    expect(copy).not.toContain("$");
    expect(labels()).toEqual([]);
  });

  it.each(["ar", "de", "es", "fr", "ja", "ko", "ru", "zh"])("%s: translated, and still no way to pay", (code) => {
    mockLang.code = code;
    const locale = require(`../../../i18n/locales/${code}.json`);
    const { v2, actions } = locale.trainerInsights;
    const callsToPay = [
      v2.renew, v2.upgrade, v2.seePlans, actions.plans, locale.earningsTrends.viewPlans,
      locale.plans.continue.renew, locale.plans.continue.choosePlan, v2.changeEnded.split(/[.。]/).slice(-2)[0].trim(),
    ];
    for (const Screen of [TrainerInsightsScreen, EarningsTrendsCard]) {
      render(Screen);
      if (Screen === TrainerInsightsScreen) tapLockedRange();
      const copy = copyOnScreen();
      expect(copy).toContain(Screen === TrainerInsightsScreen ? v2.more : locale.earningsTrends.lockedOn.replace("{{plan}}", "Pro"));
      expect(callsToPay.filter((text) => copy.includes(text))).toEqual([]);
      expect(copy).not.toMatch(STEERING);
      expect(labels()).toEqual([]);
      act(() => tree!.unmount());
    }
  });
});

describe("Android: opens the signed-in web page", () => {
  beforeEach(() => void (mockPlatform.OS = "android"));

  it("Insights: renew for the ended plan, plans for locked sections and ranges", async () => {
    render(TrainerInsightsScreen);
    tapLockedRange();
    expect(labels().sort()).toEqual(["Choose a plan", "Choose a plan", "Renew now"]);
    expect(copyOnScreen()).toContain("Renew to get your full history and insights back.");
    await press("Renew now");
    expect(mockPost).toHaveBeenCalledWith(expect.any(String), { target: "renew" });
    expect(mockOpenURL).toHaveBeenCalledWith("https://web.test/one-time");
  });

  it("renew: waits, turns slow when nothing changed, and can be cancelled", async () => {
    render(TrainerInsightsScreen);
    await press("Renew now");
    expect(copyOnScreen()).toContain("Waiting for your payment");
    await act(async () => mockAppStateListener!("active"));
    expect(copyOnScreen()).toContain("Payment can take a minute");
    expect(labels()).toEqual(expect.arrayContaining(["Refresh", "Open the website again", "Cancel"]));
    await press("Cancel");
    expect(labels()).toContain("Renew now");
  });

  it("earnings card: opens plans, no payment wording, and is a button again on return", async () => {
    render(EarningsTrendsCard);
    expect(labels()).toEqual(["Choose a plan"]);
    await press("Choose a plan");
    expect(mockPost).toHaveBeenCalledWith(expect.any(String), { target: "plans" });
    expect(copyOnScreen()).not.toMatch(/payment/i);
    await act(async () => mockAppStateListener!("active"));
    expect(labels()).toEqual(["Choose a plan"]);
  });

  it("a failed link says so and opens nothing", async () => {
    mockPost.mockRejectedValueOnce(new Error("offline"));
    render(EarningsTrendsCard);
    await press("Choose a plan");
    expect(mockAlert).toHaveBeenCalledTimes(1);
    expect(mockOpenURL).not.toHaveBeenCalled();
    expect(labels()).toEqual(["Choose a plan"]);
  });
});
