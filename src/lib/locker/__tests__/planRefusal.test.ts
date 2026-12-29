/** Every storage or plan refusal the API sends today, as an iOS store build must show it (Apple 3.1.1). */
import i18next from "i18next";

const mockPlatform = { OS: "ios" };
jest.mock("react-native", () => ({ Platform: mockPlatform }));

import { makeErrorBodyPlanSafe, planSafeServerText } from "../planRefusal";

const CODES = ["en", "ar", "de", "es", "fr", "ja", "ko", "ru", "zh"];
const locale = (code: string) => require(`../../../i18n/locales/${code}.json`);
const at = (code: string, key: string): string => key.split(".").reduce((n, k) => n[k], locale(code)) as string;

/** Copied from nq-backend-main (storageService, reportService, publicRecordingShareService, shareQuota, …). */
const REFUSALS: Record<string, string> = {
  "Storage quota exceeded. Upgrade your plan in Settings.": "locker.limit.storage",
  "Locker full. Free space or upgrade before recording.": "locker.limit.storage",
  "Locker full. Free space or upgrade.": "locker.limit.storage",
  "Sam has used their storage quota. They need to free space or upgrade before you can share.": "locker.limit.storage",
  "This recording exceeds your plan download quality. Use in-app playback or upgrade.": "locker.limit.downloadQuality",
  "Downloading session recordings requires Pro or Max. Upgrade your locker plan.": "locker.viewer.downloadNotIncluded",
  "Sharing session recordings requires Pro or Max. Upgrade your locker plan to share.": "locker.limit.sharing",
  "Public recording links require Pro or Max. Upgrade your locker plan to share.": "locker.limit.sharing",
  "Daily friend-share limit reached (5 clip copies/day on your plan). Upgrade for more.": "locker.limit.dailyShare",
  "Your locker plan allows up to 3 portfolio media items. Upgrade to add more.": "locker.limit.portfolio",
  "Upgrade to Plus to record this lesson into your locker.": "storage.recording.notIncluded",
  "Upgrade to Plus to keep this recording.": "storage.recording.notIncluded",
  "Upgrade to Plus to record this lesson.": "storage.recording.notIncluded",
  "Earnings trends require Plus or higher. Upgrade your locker plan.": "locker.limit.other",
  "CSV export requires Pro or Max analytics. Upgrade your locker plan to export.": "locker.limit.other",
};
/** Not a plan refusal, or already only a fact: the person needs to read these. */
const KEPT = [
  "Could not verify your locker plan. Try again or contact support.",
  "This shared recording requires the password set by the owner.",
  "Each clip must be 500 MB or smaller on your current plan.",
  "Game Plan PDF download is not enabled on your locker plan.",
  "Insufficient wallet balance.",
  "Max 20 clips per share.",
];

beforeAll(() =>
  i18next.init({
    resources: Object.fromEntries(CODES.map((c) => [c, { translation: locale(c) }])),
    lng: "en",
    fallbackLng: false,
  })
);
beforeEach(() => {
  mockPlatform.OS = "ios";
  delete process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE;
});

it.each(CODES)("iOS, %s: every refusal becomes the neutral text of that language", async (code) => {
  await i18next.changeLanguage(code);
  for (const [sentence, key] of Object.entries(REFUSALS)) {
    expect([sentence, planSafeServerText(sentence)]).toEqual([sentence, at(code, key)]);
  }
  expect(KEPT.map(planSafeServerText)).toEqual(KEPT);
});

it("does not depend on the word upgrade", async () => {
  await i18next.changeLanguage("en");
  const known = Object.entries(REFUSALS).filter(([s]) => !/^upgrade/i.test(s));
  for (const [sentence, key] of known) {
    const reworded = sentence.replace(/[^.]*upgrade[^.]*\.$/i, "").trim();
    expect([reworded, planSafeServerText(reworded)]).toEqual([reworded, at("en", key)]);
  }
  expect(planSafeServerText("Something new. Please upgrade.")).toBe(at("en", "locker.limit.other"));
});

it("a refused download quality still says the recording plays in the app", async () => {
  await i18next.changeLanguage("en");
  expect(planSafeServerText("This recording exceeds your plan download quality. Use in-app playback or upgrade.")).toMatch(
    /still play it in the app/
  );
});

it("rewrites the three text fields of an error body and nothing else", async () => {
  await i18next.changeLanguage("en");
  const text = "Storage quota exceeded. Upgrade your plan in Settings.";
  const body = { error: text, message: text, reason: text, code: 400, usedBytes: 1 };
  makeErrorBodyPlanSafe(body);
  const safe = at("en", "locker.limit.storage");
  expect(body).toEqual({ error: safe, message: safe, reason: safe, code: 400, usedBytes: 1 });
  expect(() => [undefined, null, "text", {}].forEach(makeErrorBodyPlanSafe)).not.toThrow();
});

it.each([["android", undefined], ["ios", "true"]])("%s with purchase flag %s keeps the server's text", (os, flag) => {
  mockPlatform.OS = os;
  if (flag) process.env.EXPO_PUBLIC_LOCKER_PLAN_PURCHASE = flag;
  const all = Object.keys(REFUSALS);
  expect(all.map(planSafeServerText)).toEqual(all);
});
