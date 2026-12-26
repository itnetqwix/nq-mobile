/** Help text shown to members: it must match the server's join window and hold no developer notes. */
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { replaceLegacyClipTerms } from "../../../lib/intl/mediaTerms";
import { FAQ_SECTIONS } from "../content/faqContent";

const locales = path.join(__dirname, "../../../i18n/locales");
const faq = FAQ_SECTIONS.flatMap((s) => [s.title, ...s.items.flatMap((i) => [i.q, i.a])]).map(replaceLegacyClipTerms);

it("has no developer wording and no doubled word in the built-in FAQ", () => {
  expect(faq.join("\n")).not.toMatch(/Expo Go|WebRTC|[Vv]ideo & videos/);
});

it("gives 30 seconds to join an instant lesson, as the server does", () => {
  expect(faq.join("\n")).not.toMatch(/2[- ]minute(s)? (join|to enter)|within 2 minutes to enter/);
  expect(faq.join("\n")).toContain("30 seconds");
  for (const file of readdirSync(locales)) {
    const json = JSON.parse(readFileSync(path.join(locales, file), "utf8"));
    expect([file, json.support.tipsBody]).toEqual([file, expect.stringContaining("Join within 30 seconds")]);
  }
  const en = JSON.parse(readFileSync(path.join(locales, "en.json"), "utf8"));
  expect(en.notifications.kinds.instant_lesson_accepted.description).toContain("Join within 30 seconds");
});
