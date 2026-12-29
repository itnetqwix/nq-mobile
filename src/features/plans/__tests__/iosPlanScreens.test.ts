/**
 * Plan card in Settings, lesson recap and the recording texts of a lesson. iOS store builds show no
 * plan price and never name a plan as the way to get something (Apple 3.1.1); Android and builds
 * that can sell a plan are unchanged.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockPlatform = { OS: "ios" };
const mockLang = { code: "en" };
let mockStorage: Record<string, unknown> = {};
jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative({ Platform: mockPlatform }));
const mockT = (key: string, vars: Record<string, unknown> = {}): string => {
  const read = (code: string) =>
    key.split(".").reduce((n: any, k) => n?.[k], require(`../../../i18n/locales/${code}.json`));
  // Like the app: a key a language lacks falls back to English.
  const text = read(mockLang.code) ?? read("en") ?? key;
  return String(text).replace(/\{\{\s*(\w+)\s*\}\}/g, (_: string, k: string) => String(vars[k] ?? ""));
};
jest.mock("@/i18n/useAppTranslation", () => ({ useAppTranslation: () => ({ t: mockT }) }));
const mockUi = () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return new Proxy({}, { get: (_, n) => (n === "__esModule" ? true : host(String(n))) });
};
jest.mock("../../../components/ui", () => mockUi());
jest.mock("@/components/ui", () => mockUi());
jest.mock("../../../components/ui/KeyboardLiftView", () => mockUi());
jest.mock("../../../lib/motion/FadeInView", () => mockUi());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({ pageSheetPaddingBottom: () => 0, pageSheetPaddingTop: () => 0 }));
jest.mock("../../calling/meetingTheme", () => ({ meetingTheme: {} }));
jest.mock("../../calling/escrowMilestone", () => ({ escrowMilestoneCopy: () => null }));
jest.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "en-US" }] }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("../../../navigation/openShellSurface", () => ({ openHomeStackScreen: jest.fn() }));
jest.mock("../../sessions/hooks/useGamePlanViewer", () => ({ useGamePlanViewer: () => ({ viewer: null }) }));
jest.mock("../../../stores/recordingUploadStore", () => ({ useRecordingUploadStore: () => [], uploadPercent: () => 0 }));
jest.mock("zustand/react/shallow", () => ({ useShallow: (f: unknown) => f }));
jest.mock("../../../config/env", () => ({ API_BASE_URL: "", API_BASE_URL_CONFIGURED: "", isLocalDevApiHost: () => false }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock("../../home/api/homeApi", () => ({ fetchStorageInfo: () => Promise.resolve(mockStorage) }));
jest.mock("../hooks/useAutopayToggle", () => ({ useAutopayToggle: () => ({ busy: false, toggle: jest.fn() }) }));
jest.mock("../hooks/usePlanWebHandoff", () => ({ usePlanWebHandoff: () => ({ busy: false, waitState: { phase: "idle" } }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const { ManagePlanCard } = require("../../settings/components/storage/ManagePlanCard");
const { SessionHandoffScreen } = require("../../calling/components/SessionHandoffScreen");
const { ScreenCaptureNoticeModal } = require("../../calling/components/ScreenCaptureNoticeModal");
const { SessionRecordingPasswordSheet } = require("../../dashboard/components/locker/SessionRecordingPasswordSheet");
const { recordingBlockedMessage } = require("../../dashboard/components/locker/planLimitCopy");

const CODES = ["en", "ar", "de", "es", "fr", "ja", "ko", "ru", "zh"];
const GB = 1024 ** 3;
const END = "2027-01-05T12:00:00.000Z";
const DATE = new Date(END).toLocaleDateString(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const subscriber = (over: Record<string, unknown> = {}) => ({
  planId: "plus_5gb",
  planLabel: "Plus",
  quotaBytes: 5 * GB,
  usedBytes: GB,
  billingInterval: "monthly",
  periodEnd: END,
  renews: true,
  billingStatus: "active",
  currency: "USD",
  autopay: { enabled: true, method: "card", nextChargeAt: END, amountCents: 399, canToggle: true },
  plans: [{ id: "pro_10gb", label: "Pro", quotaBytes: 10 * GB, monthlyPrice: 7.99, yearlyPrice: 86 }],
  ...over,
});
/** The charge after a scheduled change is worked out from the catalog price, not sent by the server. */
const changing = () => subscriber({ scheduledChange: { plan: "pro_10gb", planLabel: "Pro", interval: "monthly", at: END } });

async function text(element: React.ReactElement): Promise<string> {
  let tree!: ReactTestRenderer;
  await act(async () => void (tree = create(element)));
  const out = tree.root
    .findAll((n) => typeof n.type === "string")
    .flatMap((n) => [n.props.accessibilityLabel, n.props.label, ...n.children])
    .filter((c): c is string => typeof c === "string");
  act(() => tree.unmount());
  return out.join("\n");
}
const card = (info: unknown) => text(React.createElement(ManagePlanCard, { info }));
const recap = (entitlements: Record<string, boolean>) => {
  mockStorage = { entitlements };
  const noop = () => undefined;
  return text(
    React.createElement(SessionHandoffScreen, {
      visible: true, loading: false, isTrainer: false, summary: { sessionId: "s1" }, onRate: noop, onDone: noop,
    })
  );
};
const captureNotice = () =>
  text(React.createElement(ScreenCaptureNoticeModal, { visible: true, peerCapture: false, onDismiss: () => undefined }));
const passwordSheet = () =>
  text(React.createElement(SessionRecordingPasswordSheet, { visible: true, mode: "share", onClose: () => undefined, onSubmit: () => undefined }));

/** Digits with two decimals (3.99, 3,99) or any currency sign or code. */
const PRICE = /\d[.,]\d{2}(?!\d)(?! GB)|[$€£¥₽₩]|\bUSD\b/;
const PLAN_NAMES = /\bPlus\b|\bPro\b|\bMax\b/;

beforeEach(() => {
  delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
  delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
  mockLang.code = "en";
  mockPlatform.OS = "ios";
});

describe("iOS store build", () => {
  beforeEach(() => void (mockPlatform.OS = "ios"));

  it.each(CODES)("%s: the plan card shows the renewal date and no price", async (code) => {
    mockLang.code = code;
    for (const info of [subscriber(), changing()]) {
      const shown = await card(info);
      expect(shown).toContain(`${mockT("plans.manage.renewsOn")}: ${DATE}`);
      expect(shown).not.toContain(mockT("plans.manage.nextCharge"));
      expect(shown.replace(/\d+(\.\d+)? GB/g, "")).not.toMatch(PRICE);
    }
  });

  it.each(CODES)("%s: the lesson recap lists only what the plan has", async (code) => {
    mockLang.code = code;
    const none = await recap({});
    expect(none).toContain(mockT("calling.handoff.recordingsTitle"));
    expect(none).not.toMatch(PLAN_NAMES);
    expect(none).not.toContain(mockT("calling.handoff.passwordShare"));
    const some = await recap({ recordingDownloadEnabled: true });
    expect(some).toContain(mockT("calling.handoff.download"));
    expect(some).toContain(mockT("calling.handoff.unlocked"));
    expect(some).not.toMatch(PLAN_NAMES);
  });

  it.each(CODES)("%s: recording texts name no plan", async (code) => {
    mockLang.code = code;
    const notice = await captureNotice();
    const sheet = await passwordSheet();
    expect(notice).toContain(mockT("locker.limit.screenCapture"));
    expect(sheet).toContain(mockT("locker.limit.passwordOptional"));
    const blocked = ["plan", "quota", "ok", undefined].map((r) => recordingBlockedMessage(r, mockT));
    expect(blocked[0]).toBe(mockT("storage.recording.notIncluded"));
    // Not known to be the plan: do not claim it is.
    expect(blocked[3]).toBe("Recording is not available for this lesson.");
    expect([notice, sheet, ...blocked].join("\n")).not.toMatch(PLAN_NAMES);
  });
});

describe("Android, and iOS builds that can sell a plan: unchanged", () => {
  it.each([["android", undefined], ["ios", "true"]])("%s, purchase flag %s", async (os, flag) => {
    mockPlatform.OS = os as string;
    if (flag) process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = flag;
    expect(await card(subscriber())).toMatch(/Next charge: \D*3\.99/);
    expect(await card(changing())).toMatch(/Next charge: \D*7\.99/);
    const locked = await recap({});
    expect(locked.match(/^Pro \/ Max$/gm)).toHaveLength(2);
    expect(locked).toContain("Max only");
    expect(await captureNotice()).toContain("In-app game-plan screenshots and Plus+ Record still work.");
    expect(await passwordSheet()).toContain("Optional Max protection. Leave blank to share without a password.");
    expect(recordingBlockedMessage("plan", mockT)).toBe(
      "Needs a Locker & recording plan (Plus, Pro, or Max) — saved only in your locker."
    );
    expect(recordingBlockedMessage("quota", mockT)).toBe("Free up locker space (need ~200 MB free) to record this lesson.");
  });
});
