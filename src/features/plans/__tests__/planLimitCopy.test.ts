/**
 * Storage-full, recording and download limits. iOS store builds state the fact and nothing else
 * (Apple 3.1.1); Android and builds that can sell a plan keep the wording that mentions upgrading.
 */
import fs from "fs";
import path from "path";
import React from "react";
import i18next from "i18next";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockPlatform = { OS: "ios" };
const mockLang = { code: "en" };
let mockInfo: Record<string, unknown> = {};
jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative({ Platform: mockPlatform }));
jest.mock("@/i18n/useAppTranslation", () => ({ useAppTranslation: () => ({ t: mockT() }) }));
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return new Proxy({}, { get: (_, n) => (n === "__esModule" ? true : host(String(n))) });
});
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../lib/haptics", () => ({ haptics: { tap: jest.fn() } }));
jest.mock("../../../config/env", () => ({ API_BASE_URL: "", API_BASE_URL_CONFIGURED: "", isLocalDevApiHost: () => false }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("../../../navigation/openShellSurface", () => ({ openHomeStackScreen: jest.fn() }));
jest.mock("../PlanSheetContext", () => ({ usePlanSheet: () => ({ openPlans: jest.fn() }) }));
jest.mock("../../home/api/homeApi", () => ({ fetchStorageInfo: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: mockInfo, isLoading: false, isError: false }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const CODES = ["en", "ar", "de", "es", "fr", "ja", "ko", "ru", "zh"];
const locale = (code: string) => require(`../../../i18n/locales/${code}.json`);
/** The app's own instance: `planRefusal` reads it directly. */
const i18n = i18next;
beforeAll(() =>
  i18n.init({
    resources: Object.fromEntries(CODES.map((c) => [c, { translation: locale(c) }])),
    lng: "en",
    fallbackLng: false,
    interpolation: { escapeValue: false },
  })
);
const mockT = () => i18n.getFixedT(mockLang.code);

const { StorageUsageCard } = require("../../settings/components/storage/StorageUsageCard");
const { PlanSummaryCard } = require("../components/PlanSummaryCard");
const copy = require("../../dashboard/components/locker/planLimitCopy");

const GB = 1024 ** 3;
/** What the server sends today, including its own upgrade wording. */
const storage = (pct: number) => ({
  planId: "free",
  planLabel: "Free",
  usedBytes: (2 * GB * pct) / 100,
  quotaBytes: 2 * GB,
  recordingEnabled: false,
  fairUse: { level: "critical", message: "Locker almost full — free space or upgrade soon." },
});
const refusal = (error: string) =>
  Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status: 403, data: { error, code: 403 } } });
const UPGRADE_403 = refusal("Downloading session recordings requires Pro or Max. Upgrade your locker plan.");

let tree: ReactTestRenderer | null = null;
function text(element: React.ReactElement): string {
  act(() => void (tree = create(element)));
  const out = tree!.root
    .findAll((n) => typeof n.type === "string")
    .flatMap((n) => n.children.filter((c): c is string => typeof c === "string"));
  act(() => tree!.unmount());
  return out.join("\n");
}
const usageCard = (pct: number, isTrainer = false) => {
  const info = storage(pct);
  return text(React.createElement(StorageUsageCard, { info, used: info.usedBytes, quota: info.quotaBytes, pct, isTrainer }));
};
const summaryCard = (pct: number) => {
  mockInfo = storage(pct);
  return text(React.createElement(PlanSummaryCard));
};
const USAGE = { name: "Sam", used: "2.00 GB", quota: "2.00 GB" };
const QUALITY_403 = refusal("This recording exceeds your plan download quality. Use in-app playback or upgrade.");
/** All text of these places, at every level that changes the wording. */
const everything = () =>
  [
    ...[50, 85, 96, 100].flatMap((pct) => [usageCard(pct), usageCard(pct, true)]),
    summaryCard(100),
    copy.storageFullBody(mockT()),
    copy.recordingDownloadBlocked(mockT()),
    copy.recordingDownloadError(UPGRADE_403, mockT()),
    copy.recordingDownloadError(QUALITY_403, mockT()),
    copy.gamePlanStorageFullBody(mockT()),
    copy.portfolioLimitBody(3, mockT()),
    copy.friendStorageFullBody(USAGE, mockT()),
    copy.emailShareStorageFullBody(USAGE, mockT()),
    copy.recordingRejectedBody("plan", mockT()),
  ].join("\n");

const filled = (s: string) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String({ ...USAGE, count: 3 }[k as "name"]));

const withUpgrade = (code: string): string[] => {
  const l = locale(code);
  return [
    filled(l.calling.gamePlan.storageFullBody), filled(l.profile.featuredMediaLimitBody),
    filled(l.friends.uploadForFriend.storageFullBody), filled(l.locker.emailShareStorageFullBody),
    l.storage.recording.upgradeTrainer, l.storage.recording.upgradeTrainee,
    l.storage.warning.almostFullUpgrade, l.storage.warning.gettingFullUpgrade,
    l.plans.summary.full, l.locker.storageFullBody, l.locker.viewer.downloadRequiresPro,
  ];
};
const factsOnly = (code: string): string[] => {
  const l = locale(code);
  return [
    l.locker.limit.portfolio, l.locker.limit.downloadQuality, filled(l.locker.limit.friendStorage),
    l.storage.recording.notIncluded, l.storage.warning.almostFull, l.storage.warning.gettingFull,
    l.plans.summary.fullInfo, l.locker.storageFullInfo, l.locker.viewer.downloadNotIncluded,
  ];
};

beforeEach(() => {
  delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
  delete process.env.EXPO_PUBLIC_IOS_PLAN_PURCHASE;
  mockLang.code = "en";
});

describe("iOS store build: the fact only", () => {
  beforeEach(() => void (mockPlatform.OS = "ios"));

  it.each(CODES)("%s", async (code) => {
    mockLang.code = code;
    await i18n.changeLanguage(code);
    const shown = everything();
    expect(factsOnly(code).filter((s) => !shown.includes(s))).toEqual([]);
    expect(withUpgrade(code).filter((s) => shown.includes(s))).toEqual([]);
    // Also catches the server's English text, whatever the app language.
    expect(shown).not.toMatch(/upgrad|\bPlus\b|\bPro\b|\bMax\b|add storage|renew|web ?site|https?:|[$€£]/i);
  });

  it("a download that failed for another reason still says why", () => {
    expect(copy.recordingDownloadError(refusal("This shared recording requires the password set by the owner."), mockT())).toBe(
      "This shared recording requires the password set by the owner."
    );
  });
});

describe("Android, and iOS builds that can sell a plan: wording unchanged", () => {
  it.each([["android", undefined], ["ios", "true"]])("%s, purchase flag %s", (os, flag) => {
    mockPlatform.OS = os;
    if (flag) process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = flag;
    expect(usageCard(96)).toContain("Locker almost full — free space or upgrade soon.");
    expect(usageCard(50)).toContain("Upgrade to Plus to record live lessons into your locker.");
    expect(usageCard(50, true)).toContain("Upgrade to Plus for a larger teaching locker and live lesson recording.");
    expect(summaryCard(100)).toContain("Your locker is full. Free up space or add storage.");
    expect(copy.storageFullBody(mockT())).toContain("Upgrade in Settings → Storage plan.");
    expect(copy.recordingDownloadBlocked(mockT())).toBe(
      "Downloading session recordings requires Pro or Max. Upgrade your locker plan."
    );
    expect(copy.recordingDownloadError(UPGRADE_403, mockT())).toBe(
      "Downloading session recordings requires Pro or Max. Upgrade your locker plan."
    );
  });
});

describe("recording download when the plan lookup fails", () => {
  const failed = () => Promise.reject(new Error("offline"));
  const plan = (recordingDownloadEnabled?: boolean) => async () => ({ entitlements: { recordingDownloadEnabled } });

  it("iOS asks the server instead of claiming the plan does not include it", async () => {
    mockPlatform.OS = "ios";
    expect(await copy.recordingDownloadAccess(failed)).toBeNull();
  });

  it("Android shows the plan alert, as before", async () => {
    mockPlatform.OS = "android";
    expect(await copy.recordingDownloadAccess(failed)).toBe(false);
  });

  it.each(["ios", "android"])("%s follows the plan when it is known", async (os) => {
    mockPlatform.OS = os;
    expect(await copy.recordingDownloadAccess(plan(true))).toBe(true);
    expect(await copy.recordingDownloadAccess(plan(false))).toBe(false);
    expect(await copy.recordingDownloadAccess(plan())).toBe(false);
  });

  it("the viewer only stops a download on a known false", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../dashboard/components/locker/LockerViewerModal.tsx"), "utf8");
    expect(src).toContain("recordingDownloadAccess(fetchStorageInfo).then(setCanDownloadRecording)");
    expect(src).toContain("if (recordingSessionId && canDownloadRecording === false)");
  });
});

/** These files are too heavy to render here, so check that they only get this text from the helpers. */
it.each([
  ["dashboard/components/locker/ClipUploadModal.tsx", "storageFullBody(t)"],
  ["dashboard/components/locker/LockerViewerModal.tsx", "recordingDownloadBlocked(t)"],
  ["dashboard/components/trainer/FeaturedMediaSection.tsx", "portfolioLimitBody(max, t)"],
  ["calling/components/SessionGamePlanModal.tsx", "gamePlanStorageFullBody(t)"],
  ["calling/useInstantLessonRecording.ts", "recordingRejectedBody(payload.reason"],
  ["friends/friendUploadStorage.ts", "friendStorageFullBody("],
  ["capture/emailShareStorage.ts", "planSafeServerText(preview.message)"],
  ["clips/components/ClipShareFriendsModal.tsx", "planSafeServerText(reason)"],
])("%s does not read the upgrade text itself", (file, call) => {
  const src = fs.readFileSync(path.resolve(__dirname, "../..", file), "utf8");
  expect(src).not.toMatch(/["'][\w.]*(storageFullBody|StorageFullBody|featuredMediaLimitBody|downloadRequiresPro)["']|Upgrade (to|your|in)|or upgrade/);
  expect(src).toContain(call);
});
