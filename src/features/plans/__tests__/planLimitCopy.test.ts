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
const i18n = i18next.createInstance();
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
/** All text of the four places, at every level that changes the wording. */
const everything = () =>
  [
    ...[50, 85, 96, 100].flatMap((pct) => [usageCard(pct), usageCard(pct, true)]),
    summaryCard(100),
    copy.storageFullBody(mockT()),
    copy.recordingDownloadBlocked(mockT()),
    copy.recordingDownloadError(UPGRADE_403, mockT()),
  ].join("\n");

const withUpgrade = (code: string): string[] => {
  const l = locale(code);
  return [
    l.storage.recording.upgradeTrainer, l.storage.recording.upgradeTrainee,
    l.storage.warning.almostFullUpgrade, l.storage.warning.gettingFullUpgrade,
    l.plans.summary.full, l.locker.storageFullBody, l.locker.viewer.downloadRequiresPro,
  ];
};
const factsOnly = (code: string): string[] => {
  const l = locale(code);
  return [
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

  it.each(CODES)("%s", (code) => {
    mockLang.code = code;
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

/** The two modals are too heavy to render here, so check that they only get this text from the helper. */
it.each(["ClipUploadModal.tsx", "LockerViewerModal.tsx"])("%s does not read the upgrade text itself", (file) => {
  const src = fs.readFileSync(path.resolve(__dirname, "../../dashboard/components/locker", file), "utf8");
  expect(src).not.toMatch(/locker\.storageFullBody|downloadRequiresPro|Upgrade your locker plan/);
  expect(src).toContain('from "./planLimitCopy"');
});
