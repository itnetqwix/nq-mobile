/**
 * Hermes has no `Intl.PluralRules`. Without it i18next only knows "one" and "other", which is wrong
 * for Russian and Arabic. This adds the CLDR cardinal rules of the app's languages where they are missing.
 */
type Category = "zero" | "one" | "two" | "few" | "many" | "other";
type Rule = { categories: Category[]; select: (n: number) => Category };

const between = (n: number, from: number, to: number) => n >= from && n <= to;

const oneOther: Rule = { categories: ["one", "other"], select: (n) => (n === 1 ? "one" : "other") };
const otherOnly: Rule = { categories: ["other"], select: () => "other" };

const RULES: Record<string, Rule> = {
  en: oneOther,
  de: oneOther,
  es: oneOther,
  fr: { categories: ["one", "other"], select: (n) => (n >= 0 && n < 2 ? "one" : "other") },
  ja: otherOnly,
  ko: otherOnly,
  zh: otherOnly,
  ru: {
    categories: ["one", "few", "many", "other"],
    select: (n) => {
      if (!Number.isInteger(n)) return "other";
      const tens = n % 100;
      if (n % 10 === 1 && tens !== 11) return "one";
      return between(n % 10, 2, 4) && !between(tens, 12, 14) ? "few" : "many";
    },
  },
  ar: {
    categories: ["zero", "one", "two", "few", "many", "other"],
    select: (n) => {
      if (n === 0) return "zero";
      if (n === 1) return "one";
      if (n === 2) return "two";
      if (between(n % 100, 3, 10)) return Number.isInteger(n) ? "few" : "other";
      return Number.isInteger(n) && between(n % 100, 11, 99) ? "many" : "other";
    },
  },
};

export class AppPluralRules {
  private readonly rule: Rule;

  constructor(private readonly locale = "en") {
    this.rule = RULES[locale.split("-")[0].toLowerCase()] ?? oneOther;
  }

  select(n: number): Category {
    return this.rule.select(Math.abs(n));
  }

  resolvedOptions() {
    return { locale: this.locale, pluralCategories: [...this.rule.categories] };
  }
}

/** Leaves an engine that has its own rules alone. Must run before i18next resolves its first plural. */
export function installPluralRules(scope: { Intl?: { PluralRules?: unknown } } = globalThis as never): void {
  const intl = (scope.Intl ??= {});
  if (typeof intl.PluralRules !== "function") intl.PluralRules = AppPluralRules;
}
