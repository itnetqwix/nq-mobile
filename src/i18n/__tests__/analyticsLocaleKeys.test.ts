/**
 * Every translation key the analytics, earnings and plan screens read must exist in every locale.
 * Keys are read from the source files, so a key added in code but not in the locale files fails here
 * instead of silently showing English (or the code's default text) in the app.
 */
import fs from "fs";
import path from "path";
import i18next, { type i18n as I18n } from "i18next";
import { FEATURE_ROWS } from "../../features/settings/components/storage/planAnalyticsRows";

type Tree = { [key: string]: string | Tree };
const CODES = ["ar", "de", "es", "fr", "ja", "ko", "ru", "zh"] as const;
const tree = (code: string): Tree => require(`../locales/${code}.json`);
const en = tree("en");
const LOCALES = Object.fromEntries(CODES.map((c) => [c, tree(c)]));

const SRC = path.resolve(__dirname, "../..");
const SOURCES = [
  "features/dashboard/insights",
  "features/dashboard/screens/TrainerInsightsScreen.tsx",
  "features/dashboard/lib/insightsPlan.ts",
  "features/dashboard/lib/insightsHighlights.ts",
  "features/dashboard/lib/trainerInsights.ts",
  "features/dashboard/components/trainer/TrainerEarningsSnapshot.tsx",
  "features/wallet/components/EarningsTrendsCard.tsx",
  "features/wallet/components/TrainerEarningsPanel.tsx",
  "features/wallet/screens/TrainerEarningsScreen.tsx",
  "features/plans",
  "features/settings/components/storage",
  "features/settings/lib/managePlanActions.ts",
  "features/settings/screens/StoragePlanScreen.tsx",
  "features/dashboard/components/locker/planLimitCopy.ts",
  "lib/locker/planDisplay.ts",
  "lib/locker/planRefusal.ts",
];

function filesUnder(rel: string): string[] {
  const abs = path.join(SRC, rel);
  if (!fs.statSync(abs).isDirectory()) return [abs];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "__tests__") return [];
    const child = path.join(rel, e.name);
    return e.isDirectory() ? filesUnder(child) : /\.tsx?$/.test(e.name) ? [path.join(SRC, child)] : [];
  });
}

const get = (root: Tree, key: string) =>
  key.split(".").reduce<string | Tree | undefined>((n, k) => (n && typeof n === "object" ? n[k] : undefined), root);
const leaves = (node: string | Tree, prefix: string): string[] =>
  typeof node === "string" ? [prefix] : Object.entries(node).flatMap(([k, v]) => leaves(v, `${prefix}.${k}`));

const SUFFIXES = ["", "_zero", "_one", "_two", "_few", "_many", "_other"];
const baseKey = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");
/** An Arabic noun in the dual already says "two", so that form leaves the number out. */
const dual = (root: Tree, key: string) => (root === LOCALES.ar ? get(root, `${key}_two`) : undefined);
/** The texts behind a key: the plain one and any plural forms. */
const variants = (root: Tree, key: string) =>
  SUFFIXES.map((s) => get(root, key + s)).filter((v): v is string => typeof v === "string" && v.length > 0);
const placeholders = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");

/** Literal keys, `tr("x")` keys (InsightsBody) and the fixed start of `a.b.${x}` keys. */
function keysInSource(): string[] {
  const found = new Set<string>();
  for (const file of SOURCES.flatMap(filesUnder)) {
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/["'`]([A-Za-z]\w*(?:\.\w+)+)["'`]/g)) if (m[1].split(".")[0] in en) found.add(m[1]);
    for (const m of src.matchAll(/\btr\(\s*["'](\w+)["']/g)) found.add(`trainerInsights.v2.${m[1]}`);
    for (const m of src.matchAll(/\bt\(\s*`((?:\w+\.)+)[^`]*\$\{/g)) found.add(m[1].slice(0, -1));
  }
  return [...found];
}

/** Parts chosen at runtime. Action ids come from the server (`trainerActionsService.ts`); the app hides `create_package`. */
const ACTIONS = [
  "pending_requests", "set_up_payouts", "add_availability", "overdue_game_plans",
  "complete_profile", "waitlist", "reply_reviews", "win_back",
];
const RUNTIME_KEYS = [
  ...ACTIONS.flatMap((id) => [`trainerInsights.v2.action.${id}`, `trainerInsights.v2.actionButton.${id}`]),
  ...["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => `trainerInsights.weekday.${d}`),
  ...["d7", "d30", "d90", "d180", "d365"].map((d) => `trainerInsights.rangeShort.${d}`),
  ...FEATURE_ROWS.map((r) => `plans.compare.feature.${r.id}`),
  // Titles of the limit alerts; their screens read many other keys that are not translated yet.
  "calling.gamePlan.storageFull",
  "profile.featuredMediaLimitTitle",
  "friends.uploadForFriend.storageFullTitle",
  "locker.emailShareStorageFullTitle",
];

const SOURCE_KEYS = [...keysInSource(), ...RUNTIME_KEYS];
/** A key that names a group (`plans.nudge`) stands for everything inside it. */
const KEYS = [
  ...new Set(
    [...SOURCE_KEYS, "earningsTrends"].flatMap((k) => {
      const node = get(en, k);
      return node && typeof node === "object" ? leaves(node, k).map(baseKey) : [k];
    })
  ),
];

/** Same word in both languages, not a missing translation. */
const COGNATES: Record<string, string[]> = {
  de: ["plans.summary.details"],
  es: ["plans.popular", "earningsTrends.total"],
  fr: ["earningsTrends.total"],
};

describe("analytics, earnings and plan keys", () => {
  it("finds the keys in the source files", () => {
    expect(KEYS.length).toBeGreaterThan(280);
    expect(KEYS).toEqual(
      expect.arrayContaining([
        "earningsTrends.loadFailed",
        "earningsTrends.noData",
        "earningsTrends.lockedGeneric",
        "earningsTrends.csvLockedGeneric",
        "trainerInsights.v2.changeEnds",
        "trainerInsights.v2.lessonCount",
      ])
    );
  });

  it("en has every key", () => {
    const missing = SOURCE_KEYS.filter((k) => typeof get(en, k) !== "object" && !variants(en, k).length);
    expect(missing).toEqual([]);
  });

  it.each(CODES)("%s has every key, translated, with the same placeholders", (code) => {
    const problems: string[] = [];
    for (const key of KEYS) {
      const source = variants(en, key);
      const texts = variants(LOCALES[code], key);
      if (!texts.length) problems.push(`missing ${key}`);
      else if (texts.some((v) => v !== dual(LOCALES[code], key) && placeholders(v) !== placeholders(source[0]))) problems.push(`placeholders ${key}`);
      else if (texts.some((v) => source.includes(v)) && !COGNATES[code]?.includes(key)) problems.push(`still English ${key}`);
    }
    expect(problems).toEqual([]);
  });
});

describe("counts resolve in the language itself", () => {
  let i18n: I18n;
  beforeAll(async () => {
    i18n = i18next.createInstance();
    await i18n.init({
      resources: Object.fromEntries(["en", ...CODES].map((c) => [c, { translation: tree(c) }])),
      lng: "en",
      fallbackLng: false,
    });
  });
  const counted = KEYS.filter((k) => variants(en, k).some((v) => v.includes("{{count}}")));

  it.each(["en", ...CODES])("%s has a form for every count", (code) => {
    const t = i18n.getFixedT(code);
    const missing = counted.flatMap((k) =>
      [0, 1, 2, 3, 5, 11, 21, 30, 90, 100, 180, 365].filter((count) => t(k, { count }) === k).map((n) => `${k} (${n})`)
    );
    expect(counted.length).toBeGreaterThan(5);
    expect(missing).toEqual([]);
  });
});

/**
 * Apple 3.1.1: analytics text that iOS can show never mentions a website, buying, renewing or upgrading.
 * `planWebAction.test.ts` checks the rendered screens; this checks every string, in every language.
 */
describe("analytics copy that iOS can show has no steering", () => {
  /** Storage and download limits: the wording for Android and purchase builds; iOS has its own keys. */
  const LIMIT_COPY_WITH_UPGRADE = [
    "storage.recording.upgradeTrainer",
    "storage.recording.upgradeTrainee",
    "storage.warning.almostFullUpgrade",
    "storage.warning.gettingFullUpgrade",
    "plans.summary.full",
    "locker.storageFullBody",
    "locker.viewer.downloadRequiresPro",
    "calling.gamePlan.storageFullBody",
    "profile.featuredMediaLimitBody",
    "friends.uploadForFriend.storageFullBody",
    "locker.emailShareStorageFullBody",
  ];
  /** Names the plan that unlocks something: only where `canMentionPlanUpgrade()` is true. */
  const PLAN_TEASERS = [
    "trainerInsights.v2.more",
    "trainerInsights.v2.includedIn",
    "trainerInsights.v2.rangeLocked",
    "trainerInsights.v2.rangeLockedGeneric",
    "earningsTrends.planRequired",
    "earningsTrends.lockedOn",
    "earningsTrends.lockedGeneric",
    "earningsTrends.csvLockedOn",
    "earningsTrends.csvLockedGeneric",
  ];
  /** Shown only behind `canPurchaseLockerPlans()` or `canHandOffPlanToWeb()`, both false on iOS store builds. */
  const NOT_ON_IOS = [
    ...PLAN_TEASERS,
    // Not used by any screen any more.
    "earningsTrends.csvLocked",
    "earningsTrends.lockedPlus",
    "trainerInsights.v2.upgrade",
    "trainerInsights.v2.upgradeTo",
    "trainerInsights.v2.renew",
    "trainerInsights.v2.seePlans",
    "trainerInsights.v2.changeEnded",
    "trainerInsights.actions.plans",
    "earningsTrends.viewPlans",
    ...LIMIT_COPY_WITH_UPGRADE,
  ];
  /** "a bigger plan", "{{plan}} and above", "included in {{plan}}". */
  const TEASER: Record<string, RegExp> = {
    en: /(bigger|higher) plan|and above|unlock on|(part of|included in|need the) \{\{plan/i,
    ar: /خطة أعلى|باقة أعلى|وما فوق|(جزء من|مشمول في|خطة الخزانة) \{\{plan/,
    de: /(größeren?|größerer|höheren) Tarif|\bab \{\{plan|(Teil von|Locker-Tarif|In) \{\{plan/,
    es: /plan superior|a partir de|(parte de|Incluido en|plan del locker) \{\{plan/,
    fr: /offre supérieure|à partir de|(partie de|Inclus dans|offre Locker) \{\{plan/,
    ja: /上位プラン|以上のプラン|\{\{plan\}\}(に含まれます|ロッカープラン)/,
    ko: /상위 (플랜|요금제)|이상 플랜|\{\{plan\}\}(에 포함| 보관함 플랜)/,
    ru: /более высок|старших тариф|\{\{plan\}\} и выше|(входит в|хранилища) \{\{plan/i,
    zh: /更高级|及以上方案|包含在 \{\{plan|需要 \{\{plan/,
  };
  const ANYWHERE = /https?:|www\.|netqwix\.(com|online)|[$€£¥₽₩]\s?\d/i;
  const STEERING: Record<string, RegExp> = {
    en: /web ?site|\bweb\b|\bvisit\b|renew|\bbuy\b|purchase|upgrad|add storage|see plans|view locker plans/i,
    ar: /الموقع|الويب|جدّد|تجديد|شراء|اشترِ|ترقية|الترقية|أضف مساحة تخزين|عرض الخطط/,
    de: /website|webseite|\bweb\b|verlänger|kaufen|upgrad|erweitere|füge speicher|tarife ansehen/i,
    es: /sitio|\bweb\b|renuev|renov|comprar|mejorar|mejora (a|tu plan)|añade almacenamiento|ver planes/i,
    fr: /\bsite\b|\bweb\b|renouvel|achet|passer à|passez (bientôt )?à (?!votre)|ajoutez du stockage|voir les offres/i,
    ja: /サイト|ウェブ|購入|アップグレード|更新すると|今すぐ更新|プランを見る|容量を空けるか追加/,
    ko: /사이트|웹|구매|갱신|업그레이드|플랜 보기|저장 공간을 추가/,
    ru: /сайт|веб|продл|купи|повысить|перейдите на|перейти на|добавьте хранилище|посмотреть тарифы/i,
    zh: /网站|网页|购买|续订|升级|查看方案|增加存储空间/,
  };
  const iosKeys = KEYS.filter(
    (k) => /^(trainerInsights\.(v2|range|weekday|screenTitle|error|rangeShort|refresh)|earningsTrends\.|plans\.insightsEnded|plans\.summary\.(error|details|full|left)|storage\.(recording|warning)\.|locker\.(limit|storageFull|emailShareStorageFull|viewer\.download)|calling\.gamePlan\.storageFull|friends\.uploadForFriend\.storageFull|profile\.featuredMediaLimit)/.test(k) && !NOT_ON_IOS.includes(k)
  );

  it.each(["en", ...CODES])("%s", (code) => {
    const bad = iosKeys.filter((k) => variants(tree(code), k).some((v) => ANYWHERE.test(v) || STEERING[code].test(v) || TEASER[code].test(v)));
    expect(iosKeys.length).toBeGreaterThan(130);
    expect(bad).toEqual([]);
  });

  it.each(["en", ...CODES])("%s: the patterns do catch the Android-only wording", (code) => {
    for (const key of ["trainerInsights.v2.changeEnded", ...LIMIT_COPY_WITH_UPGRADE]) {
      expect([key, variants(tree(code), key)[0]]).toEqual([key, expect.stringMatching(STEERING[code])]);
    }
    for (const key of PLAN_TEASERS) {
      expect([key, variants(tree(code), key)[0]]).toEqual([key, expect.stringMatching(TEASER[code])]);
    }
  });
});
