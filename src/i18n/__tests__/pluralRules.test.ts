/** Plurals as a phone resolves them: Hermes has no `Intl.PluralRules`, so the app brings its own. */
import i18next from "i18next";
import { AppPluralRules, installPluralRules } from "../pluralRules";

const CODES = ["en", "ar", "de", "es", "fr", "ja", "ko", "ru", "zh"];
const tree = (code: string) => require(`../locales/${code}.json`);
const Native = Intl.PluralRules;

afterEach(() => void Object.assign(Intl, { PluralRules: Native }));

it.each(CODES)("%s: same categories as the standard rules", (code) => {
  const ours = new AppPluralRules(code);
  const native = new Native(code);
  const numbers = [...Array(1200).keys(), 0.5, 1.5, 2.5, 5.5, 11.5];
  expect(numbers.filter((n) => ours.select(n) !== native.select(n))).toEqual([]);
});

it("keeps the engine's own rules when there are some", () => {
  installPluralRules();
  expect(Intl.PluralRules).toBe(Native);
});

type Tree = { [key: string]: string | Tree };
const flat = (node: Tree, prefix = ""): Record<string, string> =>
  Object.entries(node).reduce<Record<string, string>>(
    (all, [k, v]) => (typeof v === "string" ? { ...all, [prefix + k]: v } : { ...all, ...flat(v, `${prefix}${k}.`) }),
    {}
  );

describe("without Intl.PluralRules", () => {
  async function onHermes(install: boolean) {
    Object.assign(Intl, { PluralRules: undefined });
    if (install) installPluralRules();
    const i18n = i18next.createInstance();
    await i18n.init({
      resources: Object.fromEntries(CODES.map((c) => [c, { translation: tree(c) }])),
      lng: "en",
      fallbackLng: "en",
      interpolation: { escapeValue: false },
    });
    return i18n;
  }

  it("Russian and Arabic use the right form", async () => {
    const i18n = await onHermes(true);
    const days = (code: string, count: number) => i18n.getFixedT(code)("plans.compare.days", { count });
    const ru = tree("ru").plans.compare;
    const ar = tree("ar").plans.compare;
    const form = (s: string, n: number) => s.replace("{{count}}", String(n));
    expect([1, 21, 2, 5, 11].map((n) => days("ru", n))).toEqual([
      form(ru.days_one, 1), form(ru.days_one, 21), form(ru.days_few, 2), form(ru.days_many, 5), form(ru.days_many, 11),
    ]);
    expect([2, 3, 30].map((n) => days("ar", n))).toEqual(["يومان", form(ar.days_few, 3), form(ar.days_many, 30)]);
  });

  it("is wrong without the added rules (what phones did before)", async () => {
    const i18n = await onHermes(false);
    expect(i18n.getFixedT("ar")("plans.compare.days", { count: 2 })).not.toBe("يومان");
  });

  it.each(CODES.filter((c) => c !== "en"))("%s: no translated count falls back to English", async (code) => {
    const i18n = await onHermes(true);
    const own = flat(tree(code));
    const en = flat(tree("en"));
    const bases = Object.keys(own)
      .filter((k) => k.endsWith("_other") && own[k] !== en[k])
      .map((k) => k.slice(0, -"_other".length));
    const t = i18n.getFixedT(code);
    const tEn = i18n.getFixedT("en");
    const english = bases.flatMap((k) =>
      [0, 1, 2, 3, 5, 11, 21, 100].filter((count) => t(k, { count }) === tEn(k, { count })).map((n) => `${k} (${n})`)
    );
    expect(bases.length).toBeGreaterThan(1);
    expect(english).toEqual([]);
  });
});
